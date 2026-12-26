import type { MiddlewareHandler } from "hono";
import { csrf } from "hono/csrf";
import { httpOriginCheck } from "./http-origin-check.ts";

/**
 * `app.use(httpCsrfCreate({ origin }))` on cookie-authenticated routes: Hono's `csrf()` answers a
 * form, multipart or text POST with 403 unless `Sec-Fetch-Site` is `same-origin` or `Origin` is
 * the configured public `origin` (such as `https://app.example`, no path). The request's Host and
 * `X-Forwarded-Proto` are never read, so a client cannot choose the origin. JSON and bearer
 * requests pass. Throws a `TypeError` on an `origin` that is not an http(s) origin.
 */
export const httpCsrfCreate = ({
	origin,
}: {
	origin: string;
}): MiddlewareHandler => {
	httpOriginCheck("httpCsrfCreate", origin);
	return csrf({ origin });
};
