// Entry point for the HTTP server: the API, sign-in, pages and live streams. A block marked
// with a Piece's name belongs to that Piece; `pnpm piece-remove` takes it out.
import type { Server } from "node:http";
import { type AuthnOptions, authnCreate } from "@n8io/baseline-authn";
import {
	authnServerActorRequire,
	authnServerMiddlewareCreate,
	authnServerRoutesCreate,
} from "@n8io/baseline-authn-server";
import { healthServerCreate } from "@n8io/baseline-health";
import {
	httpCsrfCreate,
	httpErrorHandle,
	httpNotFoundHandle,
	httpPublicOriginCreate,
	httpRouteName,
	httpRouterCreate,
	httpSecureHeadersCreate,
	httpServerClose,
} from "@n8io/baseline-http";
import { loggerCreate } from "@n8io/baseline-logger";
import { sharedKeepAlive } from "@n8io/baseline-shared";
import {
	type ShutdownHandle,
	shutdownHandleCreate,
} from "@n8io/baseline-shutdown";
import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { bodyLimit } from "hono/body-limit";
import { except } from "hono/combine";
import { compress } from "hono/compress";
import { createHonoServer } from "react-router-hono-server/node";
import {
	authnMemoryClientsCreate,
	authnMemoryUsersCreate,
	authnProviderOptionsCreate,
} from "#authn";
import { fooScopes } from "#contexts/foo/index.ts";
import { ENV, envLocal } from "#env";
import { browserClientsContext } from "#ui/browser-clients-context.ts";
import { uiLoadContextCreate } from "#ui/context.ts";
import { serverDevCloseCreate } from "#ui/server-dev-close.ts";
import packageJson from "../package.json" with { type: "json" };
import { actorFromClaims } from "./actor-from-claims.ts";
import { analyticsOpenSettingsGet } from "./analytics-open.ts";
import { apiPathsDocs, apiPathsOpenapi } from "./api-paths.ts";
import { apiReferenceRoutesCreate } from "./api-reference.ts";
import { bodyNative } from "./body-native.ts";
import type { BrowserClients } from "./browser-clients.ts";
import { connectionsBootOpen } from "./connections.ts";
import { type ContextMounts, contextsCreate } from "./contexts.ts";
import { errorTrackingOpenRelayGet } from "./error-tracking-open.ts";
import { errorTrackingRelayRoutesGet } from "./error-tracking-relay-routes.ts";
import { featureFlagsOpenSettingsGet } from "./feature-flags-open.ts";
import { featureFlagsProxyRoutesGet } from "./feature-flags-proxy-routes.ts";
import {
	mcpOpenAuthnOptionsCreate,
	mcpOpenRoutesCreate,
	mcpOpenRulesCreate,
	mcpOpenScopesCreate,
} from "./mcp-open.ts";
import { type RateLimits, rateLimitOpen } from "./rate-limit-open.ts";
import { rateLimitStoreRedisCreate } from "./rate-limit-store-redis.ts";
import { seedsRun } from "./seed.ts";

const logger = loggerCreate();

// The Hono app: its middleware in order, then every context's routes, the API reference and the
// OpenAPI document.
const appCreate = ({
	authn,
	browserClients,
	mounts,
	rateLimits,
}: {
	authn: Awaited<ReturnType<typeof authnCreate>>;
	browserClients: BrowserClients;
	mounts: ContextMounts[];
	rateLimits: RateLimits;
}) => {
	const app = httpRouterCreate();
	const clients = Object.values(browserClients);
	app.use(httpRouteName);
	app.onError(httpErrorHandle);
	app.use(
		httpSecureHeadersCreate({
			connectSrc: clients.flatMap(({ origins }) => origins ?? []),
			scriptSrc: clients.flatMap(({ scriptSrc }) => scriptSrc ?? []),
		}),
	);
	// Sign-in, callback and refresh answer 429 past the limit per client IP, before they do any work.
	app.use("/auth/*", rateLimits.auth);
	app.use("*", bodyNative);
	// A body over the limit throws a 413 that httpErrorHandle answers as PayloadTooLarge: 1 MB on the
	// API, 5 MB on every other route (a page's form post).
	app.use("/api/*", bodyLimit({ maxSize: 1024 * 1024 }));
	app.use("*", except(["/api/*"], bodyLimit({ maxSize: 5 * 1024 * 1024 })));
	// Cookies ride along on a cross-site request, so cookie routes refuse one; /api uses bearer tokens.
	// React Router compares a post's Origin with the request's URL, which behind a proxy names its hop.
	app.use(
		"*",
		except(
			["/api/*"],
			httpCsrfCreate({ origin: ENV.APP_URL }),
			httpPublicOriginCreate({ origin: ENV.APP_URL }),
			authnServerMiddlewareCreate(authn, { source: "cookie" }),
		),
	);
	// Before the bearer check, so a forged token counts against its IP and gets a 429 like any flood.
	app.use("/api/v1/*", rateLimits.refused);
	app.use(
		"/api/v1/*",
		authnServerMiddlewareCreate(authn, { source: "bearer" }),
	);
	// The API's limit is per Actor, so it comes after the Actor is known. A request with no token is counted
	// by IP here and gets its 401 below; a request with a bad token is counted by `refused` above, so it never reaches this.
	app.use("/api/*", rateLimits.api);
	// No Actor, no API: an anonymous request gets 401 before any route validates its input.
	app.use(
		"/api/v1/*",
		except(
			[apiPathsOpenapi, apiPathsDocs, `${apiPathsDocs}/*`],
			async (c, next) => {
				authnServerActorRequire(c);
				await next();
			},
		),
	);
	app.route("/auth", authnServerRoutesCreate(authn));
	for (const { route } of clients) {
		if (route) app.route(route.path, route.routerCreate(rateLimits));
	}
	for (const { path, router } of mounts.flatMap((m) => m.routes)) {
		app.route(path, router);
	}
	// piece-start: api-reference
	// Public like openapi.json (the guard above exempts /api/v1/docs); without this Piece it is a 404.
	app.route(apiPathsDocs, apiReferenceRoutesCreate());
	// piece-end: api-reference
	// Every operation needs a bearer token, which the API reference page's Authorize button takes.
	app.openAPIRegistry.registerComponent("securitySchemes", "bearer", {
		bearerFormat: "JWT",
		scheme: "bearer",
		type: "http",
	});
	app.doc31(apiPathsOpenapi, {
		info: { title: packageJson.name, version: "1" },
		// 3.2 is the first version that names the QUERY method.
		openapi: "3.2.0",
		security: [{ bearer: [] }],
	});
	// Unknown /api paths answer JSON, never a page.
	app.all("/api/*", httpNotFoundHandle);
	return app;
};

// The startup check, the connections, the health port and the app, wired. Nothing runs until it
// is called, so importing this file opens nothing.
const serverCreate = async () => {
	// piece-start: ui
	// Development: the dev server re-runs this file after an edit, and import.meta.hot is
	// undefined there, so each run first closes what the last one opened.
	const devRun = globalThis as { serverDevClose?: () => Promise<void> };
	if (import.meta.env.DEV) await devRun.serverDevClose?.();
	// piece-end: ui
	// The shutdown handle needs the health port, which asks it whether it is shutting down.
	const shutdownRef: { current?: ShutdownHandle } = {};
	// The startup check: connectionsOpen throws while Postgres is unreachable, so the health port
	// opens only after it and /livez never answers for a Server that cannot start.
	const connections = await connectionsBootOpen({ role: "publisher" });
	const health = healthServerCreate({
		isAlive: () => true,
		isShuttingDown: () => shutdownRef.current?.isShuttingDown() ?? false,
		port: ENV.HEALTH_PORT,
	});
	// piece-start: ui
	if (import.meta.env.DEV) {
		devRun.serverDevClose = serverDevCloseCreate({ connections, health });
	}
	// piece-end: ui
	// wiring: contexts-start
	const contexts = contextsCreate(connections);
	// wiring: contexts-end
	// Every context, built in order; the Server mounts what each returns.
	const mounts: ContextMounts[] = [
		// wiring: contexts-start
		...Object.values(contexts),
		// wiring: contexts-end
	];
	if (ENV.APP_ENV === "development" && connections.database === "memory") {
		await seedsRun(mounts);
	}

	// piece-start: queue
	// Creates queues and subscriptions; Event handlers run only in the Worker.
	if (connections.events !== "memory") {
		await connections.events.consumersSubscribe(
			mounts.flatMap((m) => m.handlers),
		);
	}
	// piece-end: queue

	// Every scope the Template's contexts define; the dev admin and the dev client hold all of them.
	const scopes: string[] = [
		...fooScopes,
		// wiring: scopes
	];
	// Every way in signs in with these, so a person is the same Actor in each.
	const authnOptions: AuthnOptions = {
		...authnProviderOptionsCreate(ENV),
		actorFromClaims,
		// Turns the provider's Actor into the app's own; see docs/agents/authn.md.
		actorLookup: null,
		logger,
		memoryClients: authnMemoryClientsCreate(scopes),
		memoryUsers: authnMemoryUsersCreate(scopes),
		memoryIssuerAllowed: envLocal,
	};
	const authn = await authnCreate(authnOptions);
	const rateLimits = rateLimitOpen({
		// Test runs carry no limits: only the tests that exercise a limit set one. Production keeps the defaults.
		apiPerMinute:
			ENV.RATE_LIMIT_API_PER_MINUTE ??
			(ENV.APP_ENV === "test" ? 1_000_000 : 300),
		authPerMinute:
			ENV.RATE_LIMIT_AUTH_PER_MINUTE ??
			(ENV.APP_ENV === "test" ? 1_000_000 : 20),
		proxies: ENV.TRUSTED_PROXY_COUNT ?? 0,
		proxyHeader: ENV.TRUSTED_PROXY_HEADER ?? null,
		// piece-start: redis
		// On Redis every instance counts together; on memory:// each counts its own.
		storeCreate: (prefix) =>
			connections.redis === "memory"
				? null
				: rateLimitStoreRedisCreate({ prefix, redis: connections.redis }),
		// piece-end: redis
	});
	const browserClients: BrowserClients = {
		// piece-start: analytics
		analytics: analyticsOpenSettingsGet({ env: ENV }),
		// piece-end: analytics
		// piece-start: error-tracking
		errorTracking: errorTrackingRelayRoutesGet(
			errorTrackingOpenRelayGet({ env: ENV }),
		),
		// piece-end: error-tracking
		// piece-start: feature-flags
		featureFlags: featureFlagsProxyRoutesGet(
			featureFlagsOpenSettingsGet({ env: ENV }),
		),
		// piece-end: feature-flags
	};
	const app = appCreate({ authn, browserClients, mounts, rateLimits });
	// piece-start: mcp
	// The MCP beside the API, with its own audience: a token for one is refused at the other.
	const mcpWrites: string[] = [];
	// The scopes those writes need, which a client asks for at sign-in. Define each at your issuer first.
	const mcpScopes: string[] = [];
	const mcpRules = mcpOpenRulesCreate({
		env: ENV,
		scopes: mcpOpenScopesCreate({ mcpScopes, scopes, writes: mcpWrites }),
	});
	// A tool whose result is cut at `mcpBudget.resultBytes`, by name, with the bytes it may answer instead.
	const mcpResultBytes: Record<string, number> = {};
	app.route(
		"/",
		mcpOpenRoutesCreate({
			authn: await authnCreate(
				mcpOpenAuthnOptionsCreate({ provider: authnOptions, rules: mcpRules }),
			),
			documentGet: async () => {
				const res = await app.request(apiPathsOpenapi);
				if (!res.ok) {
					throw new Error(`The OpenAPI document answered ${res.status}`);
				}
				return (await res.json()) as Record<string, unknown>;
			},
			mounts: mounts.flatMap((m) => m.routes),
			name: packageJson.name,
			origin: ENV.APP_URL,
			rateLimit: rateLimits.api,
			refusedRateLimit: rateLimits.refused,
			readOnly: mcpWrites.length === 0,
			resultBytes: mcpResultBytes,
			rules: mcpRules,
			// The API's own version, as its OpenAPI document states it.
			version: "1",
			writes: mcpWrites,
		}),
	);
	// piece-end: mcp
	return {
		app,
		browserClients,
		health,
		// wiring: contexts-start
		contexts,
		// wiring: contexts-end
		// Ready only once PORT is bound. A listen error such as EADDRINUSE never gets here: it
		// reaches the shutdown handle's uncaughtException handler, which logs it and exits 1.
		serverListening: ({ port }: { port: number }) => {
			health.ready();
			logger.info({ port }, "Server listening and ready");
		},
		// Outlasts the load balancer's idle timeout and starts graceful shutdown on SIGTERM;
		// serverListening reports ready.
		serverServe: (server: Server) => {
			sharedKeepAlive(server);
			shutdownRef.current = shutdownHandleCreate({
				drainDelayMs: ENV.SHUTDOWN_DRAIN_DELAY_MS ?? 5_000,
				intakes: [
					{ close: () => httpServerClose(server), name: "http" },
					...connections.intakes,
				],
				resources: [
					...connections.resources,
					{ close: () => health.close(), name: "health" },
					{ close: () => telemetryShutdown(), name: "telemetry" },
				],
			});
		},
	};
};

// piece-start: ui
// React Router serves the pages and hosts app: Vite in development, its build in production.
// serverStart boots the server and hands the Hono app to React Router's server; the entry point
// calls it, and its promise is the default export, which react-router-hono-server awaits.
const serverStart = async () => {
	const booted = await serverCreate();
	const {
		app,
		browserClients,
		health,
		// wiring: contexts-start
		contexts,
		// wiring: contexts-end
		serverListening,
		serverServe,
	} = booted;
	return createHonoServer({
		app,
		// Hashed bundles are served uncompressed by default (about 535 KB of JS on the list page). Gzip
		// cuts that to about a third, so the page's first paint lands sooner. Set before configure, so
		// the compression wraps the static files that serveStatic sends.
		beforeAll: (server) => {
			server.use("/assets/*", compress());
		},
		// Mid-rollout, a page from another version's pod asks this one for hashed files it lacks. A
		// bare 404 nothing may cache, so a retry can reach a pod that has the file.
		configure: (server) => {
			server.all("/assets/*", (c) =>
				c.text("Not Found", 404, { "cache-control": "no-store" }),
			);
		},
		// hono/logger would log every path and query; the HTTP spans and httpErrorHandle cover requests.
		defaultLogger: false,
		getLoadContext: (c) => {
			const loadContext = uiLoadContextCreate(
				c,
				// wiring: contexts-start
				contexts,
				// wiring: contexts-end
			);
			loadContext.set(browserClientsContext, browserClients);
			return loadContext;
		},
		listeningListener: serverListening,
		onServe: (node) => {
			// Development: Vite owns the server and Ctrl-C.
			if (!import.meta.env.PROD) return health.ready();
			serverServe(node as Server);
		},
		port: ENV.PORT,
	});
};

export default serverStart();
// piece-end: ui
