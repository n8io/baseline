// The client IP the rate limit counts. Never trusts a header on its own: `proxies` says how many
// reverse proxies sit in front of the Server (TRUSTED_PROXY_COUNT), and `header` which one of them
// they write (TRUSTED_PROXY_HEADER). Only that header is read, never the other, so a caller cannot
// pick its own key by sending the header the proxy does not touch.
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import {
	httpForwardedNodeAddress,
	httpForwardedParse,
} from "@n8io/baseline-http";
import type { Context } from "hono";

export type RateLimitProxyHeader = "forwarded" | "x-forwarded-for";

// Each proxy appends the address it received the request from, so the entries a caller wrote come
// first and the last `proxies` ones are ours: the client is the one that many from the right.
// Positions count every element, also one without a `for`. An entry that is not an IP (`unknown`,
// `_obfuscated`, garbage) or too few entries fall back to the socket's address, which a caller
// cannot choose. Without a Node socket (a test) every caller shares "unknown".
export const rateLimitClientIp = (
	c: Context,
	{
		header,
		proxies,
	}: { header?: RateLimitProxyHeader | null; proxies: number },
): string => {
	const socket = (c.env as { incoming?: IncomingMessage } | undefined)?.incoming
		?.socket.remoteAddress;
	if (proxies <= 0) return socket ?? "unknown";
	const hops =
		header === "forwarded"
			? httpForwardedParse(c.req.header("forwarded")).map((element) =>
					element.for === undefined
						? undefined
						: httpForwardedNodeAddress(element.for),
				)
			: (c.req.header("x-forwarded-for") ?? "")
					.split(",")
					.map((hop) => hop.trim())
					.filter((hop) => hop !== "");
	const hop = hops.at(-proxies);
	return hop !== undefined && isIP(hop) !== 0 ? hop : (socket ?? "unknown");
};
