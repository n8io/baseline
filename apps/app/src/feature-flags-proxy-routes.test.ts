import {
	createServer,
	type IncomingMessage,
	type Server,
	type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { httpErrorHandle, httpRouterCreate } from "@n8io/baseline-http";
import type { MiddlewareHandler } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	featureFlagsProxyRoutesCreate,
	featureFlagsProxyRoutesGet,
} from "./feature-flags-proxy-routes.ts";
import { rateLimitOpen } from "./rate-limit-open.ts";

// A real HTTP server stands in for Flipt: the route's fetch, headers and streaming are what is tested.
type Seen = {
	authorization?: string | undefined;
	environment?: string | undefined;
	url?: string | undefined;
};
let upstream: Server;
let origin: string;
let seen: Seen = {};
let upstreamClosed: Promise<void>;
let closedResolve: () => void;

beforeAll(async () => {
	upstream = createServer((req: IncomingMessage, res: ServerResponse) => {
		seen = {
			authorization: req.headers.authorization,
			environment: req.headers["x-flipt-environment"] as string | undefined,
			url: req.url,
		};
		if (req.url?.endsWith("/stream")) {
			res.writeHead(200, { "content-type": "text/event-stream" });
			res.write("data: first\n\n");
			res.on("close", () => closedResolve());
			return;
		}
		res.writeHead(200, {
			"content-type": "application/json",
			etag: '"v1"',
			"x-secret": "no",
		});
		res.end('{"ok":true}');
	});
	await new Promise<void>((resolve) =>
		upstream.listen(0, "127.0.0.1", resolve),
	);
	origin = Object.assign(new URL("http://127.0.0.1"), {
		port: String((upstream.address() as AddressInfo).port),
	}).origin;
});

afterAll(() => {
	upstream.closeAllConnections();
	upstream.close();
});

const rateLimitNone: MiddlewareHandler = (_, next) => next();

const appCreate = ({
	rateLimit = rateLimitNone,
	signedIn = true,
}: {
	rateLimit?: MiddlewareHandler;
	signedIn?: boolean;
} = {}) => {
	const app = httpRouterCreate();
	app.onError(httpErrorHandle);
	app.use("*", async (c, next) => {
		if (signedIn) c.set("actor", { id: "a1", kind: "user", scopes: [] });
		await next();
	});
	app.route(
		"/flags",
		featureFlagsProxyRoutesCreate({
			allowed: [
				"/client/v2/environments/default/namespaces/default",
				"/internal/v1/evaluation/snapshot/namespace/default",
			],
			headers: { "x-flipt-environment": "default" },
			path: "/flags",
			rateLimit,
			token: "read-only",
			upstream: origin,
		}),
	);
	return app;
};

// The answer is an RFC 9457 problem with this route's own code, not an empty body.
const problemExpect = async (res: Response, code: string, status: number) => {
	expect(res.status).toBe(status);
	expect(res.headers.get("content-type")).toBe("application/problem+json");
	expect(await res.json()).toMatchObject({ code, status });
};

describe("featureFlagsProxyRoutesCreate", () => {
	it("forwards a read under the allowed prefix with the token and the query, and passes some headers back", async () => {
		const res = await appCreate().request(
			"/flags/client/v2/environments/default/namespaces/default?reference=x",
			{ headers: { authorization: "Bearer browser", cookie: "session=s" } },
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true });
		expect(res.headers.get("etag")).toBe('"v1"');
		expect(res.headers.get("x-secret")).toBeNull();
		expect(seen).toEqual({
			authorization: "Bearer read-only",
			environment: "default",
			url: "/client/v2/environments/default/namespaces/default?reference=x",
		});
	});

	it("sends the pinned environment on a snapshot, whatever environment the client names", async () => {
		const res = await appCreate().request(
			"/flags/internal/v1/evaluation/snapshot/namespace/default",
			{ headers: { "x-flipt-environment": "prod" } },
		);
		expect(res.status).toBe(200);
		expect(seen).toEqual({
			authorization: "Bearer read-only",
			environment: "default",
			url: "/internal/v1/evaluation/snapshot/namespace/default",
		});
	});

	it("sends each pinned header, whatever the name, over the browser's own", async () => {
		const sent: Headers[] = [];
		const app = httpRouterCreate();
		app.use("*", async (c, next) => {
			c.set("actor", { id: "a1", kind: "user", scopes: [] });
			await next();
		});
		app.route(
			"/flags",
			featureFlagsProxyRoutesCreate({
				allowed: ["/client/v2"],
				fetcher: async (_input, init) => {
					sent.push(new Headers(init?.headers));
					return new Response("{}", { status: 200 });
				},
				headers: { "x-pinned": "server", "x-other": "two" },
				path: "/flags",
				rateLimit: rateLimitNone,
				upstream: origin,
			}),
		);
		await app.request("/flags/client/v2/x", {
			headers: { "x-pinned": "browser" },
		});
		expect(sent[0]?.get("x-pinned")).toBe("server");
		expect(sent[0]?.get("x-other")).toBe("two");
	});

	it("passes an event stream through as it arrives and ends the upstream when the browser leaves", async () => {
		upstreamClosed = new Promise((resolve) => {
			closedResolve = resolve;
		});
		const controller = new AbortController();
		const res = await appCreate().request(
			"/flags/client/v2/environments/default/namespaces/default/stream",
			{ headers: { accept: "text/event-stream" }, signal: controller.signal },
		);
		expect(res.headers.get("content-type")).toBe("text/event-stream");
		expect(res.headers.get("cache-control")).toBe("no-store");
		const reader = res.body?.getReader();
		// The upstream has not ended: this chunk is read while it is still open.
		expect(new TextDecoder().decode((await reader?.read())?.value)).toBe(
			"data: first\n\n",
		);
		controller.abort();
		await upstreamClosed;
	});

	it("answers 429 RateLimited past the limit, and sends nothing upstream", async () => {
		const limit = 2;
		const app = appCreate({
			rateLimit: rateLimitOpen({
				apiPerMinute: limit,
				authPerMinute: limit,
				proxies: 0,
			}).api,
		});
		const path = "/flags/client/v2/environments/default/namespaces/default";
		for (let i = 0; i < limit; i++) {
			expect((await app.request(path)).status).toBe(200);
		}
		seen = {};
		await problemExpect(await app.request(path), "RateLimited", 429);
		expect(seen).toEqual({});
	});

	it("counts a stream once and still passes it through unbuffered", async () => {
		upstreamClosed = new Promise((resolve) => {
			closedResolve = resolve;
		});
		const app = appCreate({
			rateLimit: rateLimitOpen({
				apiPerMinute: 1,
				authPerMinute: 1,
				proxies: 0,
			}).api,
		});
		const path =
			"/flags/client/v2/environments/default/namespaces/default/stream";
		const controller = new AbortController();
		const res = await app.request(path, { signal: controller.signal });
		const reader = res.body?.getReader();
		expect(new TextDecoder().decode((await reader?.read())?.value)).toBe(
			"data: first\n\n",
		);
		expect((await app.request(path)).status).toBe(429);
		controller.abort();
		await upstreamClosed;
	});

	it("is a 401 without an Actor, and sends nothing upstream", async () => {
		seen = {};
		const res = await appCreate({ signedIn: false }).request(
			"/flags/client/v2/environments",
		);
		expect(res.status).toBe(401);
		expect(seen).toEqual({});
	});

	it.each([
		["outside the prefix", "/flags/api/v2/environments"],
		[
			"a climb out of it",
			"/flags/client/v2/environments/default/namespaces/default/../../../../../api/v2/environments",
		],
		[
			"an encoded climb out of it",
			"/flags/client/v2/environments/default/namespaces/default/%2e%2e/%2e%2e/api",
		],
		[
			"another environment",
			"/flags/client/v2/environments/prod/namespaces/default/snapshot",
		],
		[
			"another namespace",
			"/flags/client/v2/environments/default/namespaces/other/snapshot",
		],
		[
			"a longer namespace name",
			"/flags/client/v2/environments/default/namespaces/default2/snapshot",
		],
		[
			"the snapshot of another namespace",
			"/flags/internal/v1/evaluation/snapshot/namespace/other",
		],
		[
			"an encoded slash",
			"/flags/client/v2/environments/default/namespaces/default%2fx",
		],
		[
			"an upper-case encoded slash",
			"/flags/client/v2/environments/default/namespaces/default%2Fx",
		],
		[
			"an encoded backslash",
			"/flags/client/v2/environments/default/namespaces/default%5cx",
		],
		[
			"an upper-case encoded backslash",
			"/flags/client/v2/environments/default/namespaces/default%5Cx",
		],
	])("is a 404 for %s", async (_name, path) => {
		seen = {};
		const res = await appCreate().request(path);
		await problemExpect(res, "NotFound", 404);
		expect(seen).toEqual({});
	});

	it("does not follow or pass on a redirect, which would carry the token elsewhere", async () => {
		const seenInit: RequestInit[] = [];
		const app = httpRouterCreate();
		app.use("*", async (c, next) => {
			c.set("actor", { id: "a1", kind: "user", scopes: [] });
			await next();
		});
		app.route(
			"/flags",
			featureFlagsProxyRoutesCreate({
				allowed: ["/client/v2"],
				headers: { "x-flipt-environment": "default" },
				fetcher: async (_input, init) => {
					seenInit.push(init ?? {});
					return new Response(null, {
						headers: { location: "http://evil.test/" },
						status: 302,
					});
				},
				path: "/flags",
				rateLimit: rateLimitNone,
				token: "read-only",
				upstream: origin,
			}),
		);
		const res = await app.request("/flags/client/v2/x");
		expect(seenInit[0]?.redirect).toBe("manual");
		await problemExpect(res, "UpstreamRedirect", 502);
		expect(res.headers.get("location")).toBeNull();
	});

	it("only reads: a write is a 404", async () => {
		const res = await appCreate().request("/flags/client/v2/environments", {
			method: "POST",
		});
		expect(res.status).toBe(404);
	});

	it("is a 502 when the upstream cannot be reached", async () => {
		const app = httpRouterCreate();
		app.use("*", async (c, next) => {
			c.set("actor", { id: "a1", kind: "user", scopes: [] });
			await next();
		});
		app.route(
			"/flags",
			featureFlagsProxyRoutesCreate({
				allowed: ["/client/v2"],
				headers: { "x-flipt-environment": "default" },
				path: "/flags",
				rateLimit: rateLimitNone,
				upstream: "http://127.0.0.1:1",
			}),
		);
		const res = await app.request("/flags/client/v2/x");

		await problemExpect(res, "UpstreamUnavailable", 502);
	});
});

describe("featureFlagsProxyRoutesGet", () => {
	it("puts the route under the API's rate limit", async () => {
		const { route } = featureFlagsProxyRoutesGet({
			client: null,
			origins: [],
			proxy: {
				allowed: ["/client/v2"],
				headers: {},
				path: "/flags",
				token: null,
				upstream: origin,
			},
			scriptSrc: [],
		});
		const router = route?.routerCreate({
			api: async (c) => c.body(null, 429),
			auth: rateLimitNone,
			refused: rateLimitNone,
		});
		const response = await router?.request("/client/v2/x");
		expect(response?.status).toBe(429);
	});
});
