// What the Server does for each client that runs in the page, such as analytics: its public settings, the
// sources the CSP lets it use, and the route it calls. server.ts lists them, one entry per Piece.

import type { httpRouterCreate } from "@n8io/baseline-http";
import type { RateLimits } from "./rate-limit-open.ts";

export type BrowserClient = {
	// What the page opens the client with, public by design. Null when there is no client to open.
	client: Readonly<Record<string, string>> | null;
	// The origins it reaches besides the Server's own, for the CSP's `connect-src`.
	origins?: readonly string[];
	// The route of the Server it calls, null when it needs none.
	route?: {
		path: string;
		routerCreate: (
			rateLimits: RateLimits,
		) => ReturnType<typeof httpRouterCreate>;
	} | null;
	// The sources the CSP's `script-src` adds, such as for WebAssembly.
	scriptSrc?: readonly string[];
};

export type BrowserClients = Readonly<Record<string, BrowserClient>>;
