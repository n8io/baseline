// The MCP server: Streamable HTTP at /mcp beside the API, with its own sign-in audience. The one
// file that wires the `@n8io/baseline-mcp` Package; `pnpm piece-remove mcp` deletes it with its
// helpers, their tests, its block in server.ts and its dependency, and no API route changes. Nothing
// in the API imports it: it reads the API through /api/v1/openapi.json and calls the same routes
// in process, as the Actor its own token names, never with that token.
import type { Actor, Authn } from "@n8io/baseline-authn";
import {
	httpErrorHandle,
	httpRouteName,
	httpRouterCreate,
} from "@n8io/baseline-http";
import {
	type McpAuthRules,
	type McpTool,
	mcpAuthMetadataCreate,
	mcpAuthMetadataPath,
	mcpAuthMiddlewareCreate,
	mcpTelemetryApiRun,
	mcpToolsCreate,
} from "@n8io/baseline-mcp";
import type { Handler, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ContextMounts } from "./contexts.ts";
import { type McpOpenApi, mcpOpenCallRun } from "./mcp-open-call.ts";
import type { McpOpenJson } from "./mcp-open-operation.ts";
import {
	type McpOpenAbout,
	mcpOpenRpcAnswerCreate,
	mcpOpenRpcParse,
	mcpOpenRpcParseFailure,
	mcpOpenRpcProtocolVersions,
} from "./mcp-open-rpc.ts";

/** The path of the MCP endpoint; its sign-in audience is its absolute URL. */
export const mcpOpenPath = "/mcp";

type McpOpenEnv = {
	APP_URL: string;
	AUTHN_ISSUER_URL: string;
};

/**
 * The MCP's auth rules. Its audience is its own URL (the token's resource, RFC 8707), never the
 * API's `AUTHN_AUDIENCE`, so a token for one is refused at the other. With the memory issuer
 * (`memory://`, development and test) the app is its own issuer.
 */
export const mcpOpenRulesCreate = ({
	env,
	scopes,
}: {
	env: McpOpenEnv;
	scopes: readonly string[];
}): McpAuthRules => {
	// The audience is the URL the route answers at, so a base path would make them differ.
	if (new URL(env.APP_URL).pathname !== "/") {
		throw new TypeError(
			`mcpOpenRulesCreate: APP_URL must be an origin with no path, found "${env.APP_URL}"`,
		);
	}
	const resource = new URL(mcpOpenPath, env.APP_URL).href;
	return {
		audience: resource,
		authorizationServers: [
			env.AUTHN_ISSUER_URL.startsWith("memory:")
				? new URL(env.APP_URL).origin
				: env.AUTHN_ISSUER_URL,
		],
		resource,
		scopes,
	};
};

/**
 * The scopes the MCP advertises, which a client asks the issuer for at sign-in: `mcpScopes`, once a write is
 * exposed. Reads need none. An issuer refuses the whole sign-in over one scope it does not define, so
 * the Project names them, never every scope of the API. Throws on one that is not in `scopes`.
 */
export const mcpOpenScopesCreate = ({
	mcpScopes,
	scopes,
	writes,
}: {
	mcpScopes: readonly string[];
	scopes: readonly string[];
	writes: readonly string[];
}): readonly string[] => {
	const unknown = mcpScopes.find((scope) => !scopes.includes(scope));
	if (unknown !== undefined) {
		throw new TypeError(
			`mcpOpenScopesCreate: no context defines the scope "${unknown}"`,
		);
	}
	return writes.length === 0 ? [] : mcpScopes;
};

/**
 * The options of the MCP's own `Authn`: the API's provider options with the MCP's audience, checked
 * in the token's `aud` claim (RFC 8707) whatever claim the API checks, since a token for the
 * API may carry its audience in `client_id` (a provider whose machine tokens have no `aud`).
 */
export const mcpOpenAuthnOptionsCreate = <T extends object>({
	provider,
	rules,
}: {
	provider: T;
	rules: McpAuthRules;
}): T & { audience: string; audienceClaim: "aud" } => ({
	...provider,
	audience: rules.audience,
	audienceClaim: "aud",
});

// A host no one can reach (RFC 2606): the origin a path is resolved against, then dropped.
const pathBase = new URL("http://path.invalid/");
const rootMetadataPath = new URL(
	".well-known/oauth-protected-resource",
	pathBase,
).pathname;

const metadataCacheControl = "public, max-age=3600";

// A request from a browser page names its origin; one from another site could be a DNS rebinding
// attack on a server reachable at a local address, so only this app's own origin passes (MCP
// spec security rule). A client that is not a browser sends no Origin.
const originGuardCreate = (origin: string): MiddlewareHandler => {
	const allowed = new URL(origin).origin;
	return async (c, next) => {
		const sent = c.req.header("Origin");
		if (sent !== undefined && sent !== allowed) {
			return c.json({ error: "forbidden_origin" }, 403);
		}
		return next();
	};
};

// The in-process API: the contexts' routers behind the Actor the MCP token named, with the same
// error handling as the Server and none of its sign-in, so no bearer token is read or forwarded.
const apiCreate = (mounts: ContextMounts["routes"]): McpOpenApi => {
	const inner = httpRouterCreate();
	inner.use(httpRouteName);
	inner.onError(httpErrorHandle);
	inner.use("*", async (c, next) => {
		c.set("actor", (c.env as { actor: Actor }).actor);
		await next();
	});
	for (const { path, router } of mounts) inner.route(path, router);
	// Each call runs in a child span: the router names the active span after the route that answered,
	// which must be this call's and never the MCP request's.
	return ({ actor, init, path }) =>
		mcpTelemetryApiRun({
			method: init.method ?? "GET",
			work: () => inner.request(path, init, { actor }),
		});
};

/** What `mcpOpenRoutesCreate` takes. */
export type McpOpenOptions = {
	/** The title, description and instructions the server tells a client; none by default. */
	about?: McpOpenAbout | null;
	/** The MCP's own `Authn`, made with `rules.audience` as its audience. */
	authn: Authn;
	/** The parsed `/api/v1/openapi.json`, read on the first request and kept. */
	documentGet: () => Promise<McpOpenJson>;
	mounts: ContextMounts["routes"];
	/** The Server's public origin, `APP_URL`. */
	origin: string;
	/** Counts each request per Actor; the Server's API limit fits. */
	rateLimit?: MiddlewareHandler | null;
	refusedRateLimit?: MiddlewareHandler | null;
	/** Runs every tool as an Actor with no scopes: the token's write scopes never act through a MCP that exposes no write. */
	readOnly?: boolean | null;
	/** The most bytes of a tool's result text, per tool name; `mcpBudget.resultBytes` for a tool not listed. */
	resultBytes?: Readonly<Record<string, number>> | null;
	rules: McpAuthRules;
	/** The `operationId`s of the writes to expose; none by default, so a new write is never exposed by accident. */
	writes?: readonly string[] | null;
	name: string;
	version: string;
};

/**
 * The router the Server mounts at `/`: the endpoint at `/mcp` (POST only; a GET gets 405, since
 * there is no server-sent stream) and the protected-resource metadata at its well-known path, which
 * is public. The endpoint answers 401 with the `WWW-Authenticate` challenge to a missing or invalid
 * token and 403 to a request from another origin.
 */
export const mcpOpenRoutesCreate = ({
	about,
	authn,
	documentGet,
	mounts,
	name,
	origin,
	rateLimit,
	refusedRateLimit,
	readOnly,
	resultBytes,
	rules,
	version,
	writes,
}: McpOpenOptions) => {
	const api = apiCreate(mounts);
	let loaded: Promise<{
		document: McpOpenJson;
		tools: readonly McpTool[];
	}> | null = null;
	// The tools are built once, from the API's document, on the first request: the Server's own
	// router is complete by then. A failed read is not kept.
	const toolsLoad = () => {
		loaded ??= mcpTelemetryApiRun({ method: "GET", work: documentGet })
			.then((document) => ({
				document,
				tools: mcpToolsCreate({
					document,
					policy: { writes: [...(writes ?? [])] },
				}),
			}))
			.catch((error: unknown) => {
				loaded = null;
				throw error;
			});
		return loaded;
	};

	const endpoint = httpRouterCreate();
	endpoint.use("*", originGuardCreate(origin));
	endpoint.use("*", bodyLimit({ maxSize: 1024 * 1024 }));
	// Forged bearer tokens count against the IP before the token is checked.
	if (refusedRateLimit) endpoint.use("*", refusedRateLimit);
	endpoint.use("*", mcpAuthMiddlewareCreate({ authn, rules }));
	// The limiter keys on `actor`, which the API's own sign-in sets; here the MCP's does.
	endpoint.use("*", async (c, next) => {
		c.set("actor", c.var.mcpActor);
		await next();
	});
	if (rateLimit) endpoint.use("*", rateLimit);
	endpoint.post("/", async (c) => {
		const sentVersion = c.req.header("MCP-Protocol-Version");
		if (
			sentVersion !== undefined &&
			!mcpOpenRpcProtocolVersions.some((supported) => supported === sentVersion)
		) {
			return c.json({ error: "unsupported_protocol_version" }, 400);
		}
		const parsed = mcpOpenRpcParse(await c.req.text());
		const answer =
			parsed === null
				? mcpOpenRpcParseFailure()
				: await mcpOpenRpcAnswerCreate({
						message: parsed.message,
						protocolVersion: sentVersion ?? null,
						server: {
							about: about ?? null,
							call: async ({ args, tool }) =>
								mcpOpenCallRun({
									actor:
										readOnly === true
											? { ...c.var.mcpActor, scopes: [] }
											: c.var.mcpActor,
									api,
									args,
									document: (await toolsLoad()).document,
									resultBytes: resultBytes?.[tool.name] ?? null,
									tool,
								}),
							name,
							tools: async () => (await toolsLoad()).tools,
							version,
						},
					});
		return answer.body === null
			? c.body(null, answer.status)
			: c.json(answer.body, answer.status);
	});
	endpoint.all("/", (c) =>
		c.json({ error: "method_not_allowed" }, 405, { Allow: "POST" }),
	);

	const router = httpRouterCreate();
	router.route(mcpOpenPath, endpoint);
	// A URL pasted into Claude with a trailing slash reaches the same endpoint.
	router.route(new URL("mcp/", pathBase).pathname, endpoint);
	const metadata = mcpAuthMetadataCreate({
		...rules,
		resourceName: about?.title ?? null,
	});
	const metadataGet: Handler = (c) =>
		c.json(metadata, 200, { "cache-control": metadataCacheControl });
	// A client that skips the resource's path suffix asks the root well-known path; same body.
	for (const path of [mcpAuthMetadataPath(rules), rootMetadataPath]) {
		router.get(path, metadataGet);
	}
	return router;
};
