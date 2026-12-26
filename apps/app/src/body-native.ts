// Gives bodyLimit a native request. For a body with no Content-Length (a DELETE with no body, a chunked
// POST) it copies the request with `new Request(raw, init)`, and the Node adapter's request is not a
// native Request, so that copy throws ERR_INVALID_URL (n8io/baseline#485). Drop this once hono's bodyLimit
// or the Node adapter can copy the adapter's request.
import type { MiddlewareHandler } from "hono";

export const bodyNative: MiddlewareHandler = async (c, next) => {
	const { body, headers, method, signal, url } = c.req.raw;
	if (
		body &&
		(!headers.has("content-length") || headers.has("transfer-encoding"))
	) {
		const init: RequestInit & { duplex: "half" } = {
			body,
			duplex: "half",
			headers,
			method,
			signal,
		};
		// mutates: Hono has no other way to give later handlers the replayed body
		c.req.raw = new Request(url, init);
	}
	await next();
};
