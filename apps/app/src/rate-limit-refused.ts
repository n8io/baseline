import type { Context, MiddlewareHandler } from "hono";
import { MemoryStore, type Store } from "hono-rate-limiter";

// Limits refused requests per key, before the bearer check. A refusal is a 401, or a 403 that set no
// Actor (a caller the Actor lookup turned away). Only a refusal reaches the shared store. Once a key's
// count is over the limit, this process blocks it locally until the window resets, so a success makes
// no store call. Another process learns of the block from its own refusals, and a request already in
// flight when a block lands still reaches the token check.
export const rateLimitRefusedCreate = ({
	keyGenerator,
	limit,
	maxBlocked,
	onLimited,
	store,
	windowMs,
}: {
	keyGenerator: (c: Context) => string;
	limit: number;
	maxBlocked: number;
	onLimited: (c: Context) => Response;
	store?: Store | null;
	windowMs: number;
}): MiddlewareHandler => {
	const counts: Store = store ?? new MemoryStore();
	// The library's stores read only `windowMs` from init, and its own limiter would call init for them.
	counts.init?.({ windowMs } as Parameters<NonNullable<Store["init"]>>[0]);
	// Keyed by client, valued by when the block ends. Eviction drops the oldest insertion, which is close
	// to the soonest expiry: each block lasts about a window from its first refusal.
	const blockedUntil = new Map<string, number>();

	const blockedAt = ({
		key,
		now,
	}: {
		key: string;
		now: number;
	}): number | undefined => {
		const until = blockedUntil.get(key);
		if (until === undefined || until > now) return until;
		blockedUntil.delete(key);
		return undefined;
	};

	const blockAdd = ({
		key,
		now,
		until,
	}: {
		key: string;
		now: number;
		until: number;
	}): void => {
		// Re-adding moves the key to the end, so a key already blocked does not evict another block.
		blockedUntil.delete(key);
		for (const [oldKey, oldUntil] of blockedUntil) {
			if (oldUntil > now && blockedUntil.size < maxBlocked) break;
			blockedUntil.delete(oldKey);
		}
		blockedUntil.set(key, until);
	};

	// The draft-7 headers the library sends a refused caller, so a block answers like the other limits.
	const limited = ({
		c,
		now,
		until,
	}: {
		c: Context;
		now: number;
		until: number;
	}): Response => {
		const resetSeconds = Math.ceil((until - now) / 1000);
		c.header("RateLimit-Policy", `${limit};w=${Math.ceil(windowMs / 1000)}`);
		c.header("RateLimit", `limit=${limit}, remaining=0, reset=${resetSeconds}`);
		c.header("Retry-After", String(resetSeconds));
		return onLimited(c);
	};

	const refusalCount = async ({
		key,
		now,
	}: {
		key: string;
		now: number;
	}): Promise<void> => {
		const { resetTime, totalHits } = await counts.increment(key);
		if (totalHits >= limit) {
			blockAdd({ key, now, until: resetTime?.getTime() ?? now + windowMs });
		}
	};

	return async (c, next) => {
		const key = keyGenerator(c);
		const now = Date.now();
		const until = blockedAt({ key, now });
		if (until !== undefined) return limited({ c, now, until });

		await next();
		if (isRefusal(c)) await refusalCount({ key, now });
		return undefined;
	};
};

// A 403 that set an Actor is a known caller refused a scope, and no per-Actor limit covers it.
const isRefusal = (c: Context): boolean =>
	c.res.status === 401 ||
	(c.res.status === 403 && c.get("actor") === undefined);
