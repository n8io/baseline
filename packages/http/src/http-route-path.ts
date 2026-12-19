import type { Context } from "hono";
import { matchedRoutes, routePath } from "hono/route";

/**
 * The pattern of the route that answered (`/api/v1/foos/:fooId`), read after `next()` or from
 * `app.onError`. Hono 5 resets `routeIndex` to the reading middleware once `next()` returns, so
 * this takes the last matched route that is not a catch-all (a pattern ending in `*`), and falls
 * back to the current route's pattern when only catch-alls matched.
 */
export const httpRoutePath = (c: Context): string =>
	matchedRoutes(c).findLast((route) => !route.path.endsWith("*"))?.path ??
	routePath(c);
