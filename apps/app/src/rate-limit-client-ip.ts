// The client IP the rate limit counts. Never trusts a header on its own: `proxies` says how many
// reverse proxies sit in front of the Server (TRUSTED_PROXY_COUNT), and only then is
// X-Forwarded-For read.
import type { IncomingMessage } from "node:http";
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
	const hops = (c.req.header("x-forwarded-for") ?? "")
		.split(",")
		.map((hop) => hop.trim())
		.filter((hop) => hop !== "");
	return hops.at(-proxies) ?? socket ?? "unknown";
};
