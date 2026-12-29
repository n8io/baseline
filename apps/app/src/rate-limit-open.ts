// The rate limits for the Server: per client IP on /auth/*, per Actor on /api/* and /flags (per IP while
// anonymous), and per IP on /api/v1 and /mcp for refused bearer checks, with its own count at the API's limit.
// The counts live in the store `storeCreate` gives, else in this process.
import { httpErrorBodyCreate, httpProblemHeaders } from "@n8io/baseline-http";
import type { Context, MiddlewareHandler } from "hono";
import { rateLimiter, type Store } from "hono-rate-limiter";
import {
	type RateLimitProxyHeader,
	rateLimitClientIp,
} from "./rate-limit-client-ip.ts";
import { rateLimitKeyAddress } from "./rate-limit-key-address.ts";
import { rateLimitRefusedCreate } from "./rate-limit-refused.ts";

const windowMs = 60_000;
// The most keys one process blocks at once; past it the oldest block is dropped early.
const refusedMaxBlocked = 10_000;

// The limiter's own RateLimit and Retry-After headers stay on this problem answer.
const rateLimitExceeded = (c: Context): Response =>
	c.json(
		httpErrorBodyCreate({ type: "RateLimited" }, 429),
		429,
		httpProblemHeaders,
	);

export type RateLimits = {
	api: MiddlewareHandler;
	auth: MiddlewareHandler;
	// Refusals per IP (a 401, or a 403 with no Actor), counted before the bearer check. See rate-limit-refused.ts.
	refused: MiddlewareHandler;
};

// `proxies` is TRUSTED_PROXY_COUNT and `proxyHeader` TRUSTED_PROXY_HEADER. `storeCreate(prefix)` gives one limiter's store, or null for the
// memory one, which counts only what this process sees.
export const rateLimitOpen = ({
	apiPerMinute,
	authPerMinute,
	proxies,
	proxyHeader,
	storeCreate,
}: {
	apiPerMinute: number;
	authPerMinute: number;
	proxies: number;
	proxyHeader?: RateLimitProxyHeader | null;
	storeCreate?: ((prefix: string) => Store | null) | null;
}): RateLimits => {
	const ip = (c: Context) =>
		`ip:${rateLimitKeyAddress(rateLimitClientIp(c, { header: proxyHeader ?? null, proxies }))}`;
	const common = {
		handler: rateLimitExceeded,
		// draft-7 sends `RateLimit` and `RateLimit-Policy`; the limiter adds `Retry-After` on a refusal.
		standardHeaders: "draft-7",
		windowMs,
	} as const;
	// The library takes no store key at all for its memory store, not an undefined one.
	const store = (prefix: string) => {
		const created = storeCreate?.(prefix);
		return created ? { store: created } : {};
	};
	return {
		api: rateLimiter({
			...common,
			keyGenerator: (c) => {
				const actor = c.get("actor");
				return actor === undefined ? ip(c) : `actor:${actor.kind}:${actor.id}`;
			},
			limit: apiPerMinute,
			...store("rl:api:"),
		}),
		auth: rateLimiter({
			...common,
			keyGenerator: ip,
			limit: authPerMinute,
			...store("rl:auth:"),
		}),
		refused: rateLimitRefusedCreate({
			keyGenerator: ip,
			limit: apiPerMinute,
			maxBlocked: refusedMaxBlocked,
			onLimited: rateLimitExceeded,
			store: storeCreate?.("rl:refused:") ?? null,
			windowMs,
		}),
	};
};
