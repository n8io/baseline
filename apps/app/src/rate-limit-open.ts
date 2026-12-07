// The rate limits for the Server: per client IP on /auth/*, per Actor on /api/* (per IP while
// anonymous). The counts live in the store `storeCreate` gives, else in this process.
import type { Context, MiddlewareHandler } from "hono";
import { rateLimiter, type Store } from "hono-rate-limiter";
import { rateLimitClientIp } from "./rate-limit-client-ip.ts";

const windowMs = 60_000;

// `httpErrorHandle` answers an error with this `httpStatus` and `type` as a problem body, and the
// RateLimit headers the limiter already set stay on it.
const rateLimitExceeded = (): never => {
	throw Object.assign(new Error("RateLimited"), {
		httpStatus: 429,
		type: "RateLimited",
	});
};

export type RateLimits = {
	api: MiddlewareHandler;
	auth: MiddlewareHandler;
};

// `proxies` is TRUSTED_PROXY_COUNT. `storeCreate(prefix)` gives one limiter's store, or null for the
// memory one, which counts only what this process sees.
export const rateLimitOpen = ({
	apiPerMinute,
	authPerMinute,
	proxies,
	storeCreate,
}: {
	apiPerMinute: number;
	authPerMinute: number;
	proxies: number;
	storeCreate?: ((prefix: string) => Store | null) | null;
}): RateLimits => {
	const ip = (c: Context) => `ip:${rateLimitClientIp(c, proxies)}`;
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
	};
};
