// The Server's same-origin route to the flag service's client API: the browser's flag client cannot send
// an authorization header on its event stream, so it asks the Server, which adds the read-only token.
// The browser holds no token and the flag service stays on a private address. Only a signed-in Actor's
// GET reaches the service, and only under `allowed`, which names the one environment and namespace
// to read (the browser's own choice of either is never sent on). The answer is passed through as it arrives, so a
// Server-Sent Events stream stays open. `pnpm piece-remove feature-flags` deletes this file.
import { authnServerActorRequire } from "@n8io/baseline-authn-server";
import {
	httpErrorBodyCreate,
	httpProblemHeaders,
	httpRouterCreate,
} from "@n8io/baseline-http";
import { loggerCreate } from "@n8io/baseline-logger";
import type { MiddlewareHandler } from "hono";

import type { BrowserClient } from "./browser-clients.ts";

const logger = loggerCreate();

// What a response carries back to the browser: not the length or encoding fetch already undid.
const answerHeaders = ["cache-control", "content-type", "etag"] as const;

// An encoded slash or backslash could name a path the service decodes differently than this check does.
const encodedSeparator = /%(?:2f|5c)/i;

// The router mounted at `path`. `fetcher` is a test's seam; the Server uses the global `fetch`.
export const featureFlagsProxyRoutesCreate = ({
	allowed,
	fetcher = null,
	headers: pinned = {},
	path,
	rateLimit,
	token,
	upstream,
}: {
	// The only upstream paths the browser may read: each, or anything below it, such as
	// `/client/v2/environments/default/namespaces/default`.
	allowed: readonly string[];
	fetcher?: typeof fetch | null;
	// Headers sent upstream whatever the browser asks, such as the one that pins the environment the
	// service reads the flags of. The open file that builds the proxy settings fills them.
	headers?: Readonly<Record<string, string>>;
	path: string;
	rateLimit: MiddlewareHandler;
	token?: string | null;
	// The flag service's private address, such as `http://flags:8080`.
	upstream: string;
}) => {
	const base = upstream.replace(/\/+$/, "");
	const basePath = new URL(base).pathname.replace(/\/+$/, "");
	// The upstream's URL at `pathname` below its own path. Set through `url.pathname`, never parsed from a
	// joined string, so a `//host` in the browser's path stays a path and cannot change the host.
	const upstreamUrlAt = (pathname: string): URL => {
		const url = new URL(base);
		url.pathname = `${basePath}${pathname}`;
		return url;
	};
	const router = httpRouterCreate();
	// An answer of this route that is its own, not the service's: a problem body, as the rest of the API sends.
	const problem = (status: 404 | 502, code: string): Response =>
		Response.json(httpErrorBodyCreate({ type: code }, status), {
			headers: httpProblemHeaders,
			status,
		});
	router.get("/*", rateLimit, async (c) => {
		authnServerActorRequire(c);
		if (encodedSeparator.test(new URL(c.req.url).pathname)) {
			return problem(404, "NotFound");
		}
		const rest = c.req.path.slice(path.length);
		const target = upstreamUrlAt(rest);
		target.search = new URL(c.req.url).search;
		// Checked after the URL has resolved any `..`, so a path cannot climb out of `allowed`. A whole
		// segment must match: `/namespaces/default` is not `/namespaces/default2`.
		if (
			!allowed.some((prefix) => {
				const full = upstreamUrlAt(prefix).pathname;
				return (
					target.pathname === full || target.pathname.startsWith(`${full}/`)
				);
			})
		) {
			return problem(404, "NotFound");
		}
		const headers = new Headers({ accept: c.req.header("accept") ?? "*/*" });
		const etag = c.req.header("if-none-match");
		if (etag) headers.set("if-none-match", etag);
		// Set after the browser's own, so a pinned header always wins.
		for (const [name, value] of Object.entries(pinned)) {
			headers.set(name, value);
		}
		if (token) headers.set("authorization", `Bearer ${token}`);
		try {
			const answer = await (fetcher ?? fetch)(target, {
				headers,
				// A redirect would send the token wherever the service names; none is followed or passed on.
				redirect: "manual",
				// Ends the upstream request when the browser goes away, so a closed tab closes its stream.
				signal: c.req.raw.signal,
			});
			if (answer.status >= 300 && answer.status < 400) {
				logger.warn(
					{ "http.response.status_code": answer.status },
					"The flag service answered with a redirect; none is followed",
				);
				await answer.body?.cancel();
				return problem(502, "UpstreamRedirect");
			}
			const out = new Headers();
			for (const name of answerHeaders) {
				const value = answer.headers.get(name);
				if (value) out.set(name, value);
			}
			if (answer.headers.get("content-type")?.startsWith("text/event-stream")) {
				// A reverse proxy in front must not hold the stream back.
				out.set("cache-control", "no-store");
				out.set("x-accel-buffering", "no");
			}
			return new Response(answer.body, { headers: out, status: answer.status });
		} catch (err) {
			logger.error({ err }, "The flag service could not be reached");
			return problem(502, "UpstreamUnavailable");
		}
	});
	return router;
};

// The page's client with the route that answers it, from featureFlagsOpenSettingsGet.
export const featureFlagsProxyRoutesGet = ({
	proxy,
	...settings
}: Omit<BrowserClient, "route"> & {
	proxy: Omit<
		Parameters<typeof featureFlagsProxyRoutesCreate>[0],
		"rateLimit"
	> | null;
}): BrowserClient => ({
	...settings,
	route: proxy && {
		path: proxy.path,
		routerCreate: ({ api }) =>
			featureFlagsProxyRoutesCreate({ ...proxy, rateLimit: api }),
	},
});
