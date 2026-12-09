// The Server's same-origin route to the flag service's client API: the browser's flag client cannot send
// an authorization header on its event stream, so it asks the Server, which adds the read-only token.
// The browser holds no token and the flag service stays on a private address. Only a signed-in Actor's
// GET reaches the service, and only under `allowed`. The answer is passed through as it arrives, so a
// Server-Sent Events stream stays open. `pnpm piece-remove feature-flags` deletes this file.
import { authnServerActorRequire } from "@n8io/baseline-authn-server";
import { httpRouterCreate } from "@n8io/baseline-http";

// What a response carries back to the browser: not the length or encoding fetch already undid.
const answerHeaders = ["cache-control", "content-type", "etag"] as const;

// The router mounted at `path`. `fetcher` is a test's seam; the Server uses the global `fetch`.
export const featureFlagsProxyRoutesCreate = ({
	allowed,
	fetcher = fetch,
	path,
	token,
	upstream,
}: {
	// The only upstream path prefixes the browser may read, such as `/client/v2/`.
	allowed: readonly string[];
	fetcher?: typeof fetch;
	path: string;
	token?: string | null;
	// The flag service's private address, such as `http://flipt:8080`.
	upstream: string;
}) => {
	const base = upstream.replace(/\/+$/, "");
	const basePath = new URL(base).pathname.replace(/\/+$/, "");
	const router = httpRouterCreate();
	router.get("/*", async (c) => {
		authnServerActorRequire(c);
		const rest = c.req.path.slice(path.length);
		const target = new URL(`${base}${rest}${new URL(c.req.url).search}`);
		// Checked after the URL has resolved any `..`, so a path cannot climb out of `allowed`.
		if (
			!allowed.some((prefix) =>
				target.pathname.startsWith(`${basePath}${prefix}`),
			)
		) {
			return c.body(null, 404);
		}
		const headers = new Headers({ accept: c.req.header("accept") ?? "*/*" });
		// The client names its environment in a header on the snapshot, which Flipt reads.
		for (const name of ["if-none-match", "x-flipt-environment"]) {
			const value = c.req.header(name);
			if (value) headers.set(name, value);
		}
		if (token) headers.set("authorization", `Bearer ${token}`);
		try {
			const answer = await fetcher(target, {
				headers,
				// Ends the upstream request when the browser goes away, so a closed tab closes its stream.
				signal: c.req.raw.signal,
			});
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
		} catch {
			return c.body(null, 502);
		}
	});
	return router;
};
