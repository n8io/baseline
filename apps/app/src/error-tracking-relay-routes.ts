// Takes the error reports a page posts and hands them to the error tracker from the Server, so no ad
// blocker stops them and the browser holds no address or key of its own. Open to anyone, signed in or
// not: the sign-in page can fail too. `pnpm piece-remove error-tracking` deletes this file.
import { httpRouterCreate } from "@n8io/baseline-http";
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { BrowserClient } from "./browser-clients.ts";

// A report is a few stacks and clicks; the largest the browser builds is far below this.
const reportBytesMax = 256 * 1024;

export const errorTrackingRelayRoutesCreate = ({
	rateLimit,
	relay,
}: {
	rateLimit: MiddlewareHandler;
	relay: (request: Request) => Promise<Response>;
}) => {
	const router = httpRouterCreate();
	router.post("/", rateLimit, bodyLimit({ maxSize: reportBytesMax }), (c) =>
		relay(c.req.raw),
	);
	return router;
};

// The page's client and the route it posts to, from errorTrackingOpenRelayGet. No client without a relay.
export const errorTrackingRelayRoutesGet = (
	opened: {
		path: string;
		relay: (request: Request) => Promise<Response>;
	} | null,
): BrowserClient =>
	opened
		? {
				client: { path: opened.path },
				route: {
					path: opened.path,
					routerCreate: ({ api }) =>
						errorTrackingRelayRoutesCreate({
							rateLimit: api,
							relay: opened.relay,
						}),
				},
			}
		: { client: null };
