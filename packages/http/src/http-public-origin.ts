import type { MiddlewareHandler } from "hono";
import { httpOriginCheck } from "./http-origin-check.ts";

/**
 * `app.use(httpPublicOriginCreate({ origin }))` before the pages: behind a proxy that ends TLS or
 * changes the Host, a request's URL names the proxy's hop, `http://10.0.0.5:3000/foos`. Later
 * handlers get it on the configured public `origin` instead, so React Router's own check of a form
 * post's `Origin` passes and a loader reads the address the browser used. The path, query, method,
 * headers, body and signal stay as they are, and `X-Forwarded-*` is never read. Throws a
 * `TypeError` on an `origin` that is not an http(s) origin.
 */
export const httpPublicOriginCreate = ({
	origin,
}: {
	origin: string;
}): MiddlewareHandler => {
	httpOriginCheck("httpPublicOriginCreate", origin);
	return async (c, next) => {
		const received = new URL(c.req.raw.url);
		if (received.origin !== origin) {
			// The path is set, never resolved: a path such as //evil.example stays a path.
			const url = new URL(origin);
			url.pathname = received.pathname;
			url.search = received.search;
			// Read one by one, because the Node adapter's request is not a native Request.
			const { body, headers, method, signal } = c.req.raw;
			const init: RequestInit & { duplex: "half" } = {
				body,
				duplex: "half",
				headers,
				method,
				signal,
			};
			// mutates: Hono has no other way to give later handlers another request
			c.req.raw = new Request(url, init);
		}
		await next();
	};
};
