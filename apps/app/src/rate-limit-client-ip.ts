// The client IP the rate limit counts. Never trusts a header on its own: `proxies` says how many
// reverse proxies sit in front of the Server (TRUSTED_PROXY_COUNT), and only then is
// the proxy header is read: the standard `Forwarded` (RFC 7239) when the request has one with a
// `for`, else X-Forwarded-For.
import type { IncomingMessage } from "node:http";
import {
	httpForwardedNodeAddress,
	httpForwardedParse,
} from "@n8io/baseline-http";
import type { Context } from "hono";

// Each proxy appends the address it received the request from, so the entries a caller wrote come
// first and the last `proxies` ones are ours: the client is the one that many from the right. Fewer
// entries than proxies means the request did not come through them all, so it falls back to the
// socket's address, which a caller cannot choose. Without a Node socket (a test) every caller shares
// "unknown".
export const rateLimitClientIp = (c: Context, proxies: number): string => {
	const socket = (c.env as { incoming?: IncomingMessage } | undefined)?.incoming
		?.socket.remoteAddress;
	if (proxies <= 0) return socket ?? "unknown";
	const forwarded = httpForwardedParse(c.req.header("forwarded"))
		.map((element) => element.for)
		.filter((node) => node !== undefined)
		.map(httpForwardedNodeAddress);
	const hops =
		forwarded.length > 0
			? forwarded
			: (c.req.header("x-forwarded-for") ?? "")
					.split(",")
					.map((hop) => hop.trim())
					.filter((hop) => hop !== "");
	return hops.at(-proxies) ?? socket ?? "unknown";
};
