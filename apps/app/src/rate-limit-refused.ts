import type { Context, MiddlewareHandler } from "hono";
import type { ClientRateLimitInfo, Store } from "hono-rate-limiter";

// Limits refused requests per key, before the bearer check. A refusal is a 401, or a 403 that set no
// Actor (a caller the Actor lookup turned away). Only a refusal reaches the shared store. Once a key's
// count is over the limit, this process blocks it locally until the window resets, so a success makes
// no store call. Another process learns of the block from its own refusals, so it may let a few more
// through before it does.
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
	const counts: Store = store ?? memoryCountsCreate(windowMs);
	// The library's stores read only `windowMs` from init, and its own limiter would call init for them.
	counts.init?.({ windowMs } as Parameters<NonNullable<Store["init"]>>[0]);
	// Insertion order is expiry order, because every block lasts one window.
	const blockedUntil = new Map<string, number>();

	const blockedAt = (key: string, now: number): number | undefined => {
		const until = blockedUntil.get(key);
		if (until === undefined) return undefined;
		if (until > now) return until;
		blockedUntil.delete(key);
		return undefined;
	};

	const blockAdd = (key: string, until: number, now: number): void => {
		for (const [oldKey, oldUntil] of blockedUntil) {
			if (oldUntil > now && blockedUntil.size < maxBlocked) break;
			blockedUntil.delete(oldKey);
		}
		blockedUntil.set(key, until);
	};

	// The draft-7 headers the library sends a refused caller, so a block answers like the other limits.
	const limited = (c: Context, until: number, now: number): Response => {
		const resetSeconds = Math.ceil((until - now) / 1000);
		c.header("RateLimit-Policy", `${limit};w=${Math.ceil(windowMs / 1000)}`);
		c.header("RateLimit", `limit=${limit}, remaining=0, reset=${resetSeconds}`);
		c.header("Retry-After", String(resetSeconds));
		return onLimited(c);
	};

	const refusalCount = async (key: string, now: number): Promise<void> => {
		const { resetTime, totalHits } = await counts.increment(key);
		if (totalHits >= limit) {
			blockAdd(key, resetTime?.getTime() ?? now + windowMs, now);
		}
	};

	return async (c, next) => {
		const key = keyGenerator(c);
		const now = Date.now();
		const until = blockedAt(key, now);
		if (until !== undefined) return limited(c, until, now);

		await next();
		if (isRefusal(c)) await refusalCount(key, now);
		return undefined;
	};
};

// A 403 that set an Actor is a known caller refused a scope, and no per-Actor limit covers it.
const isRefusal = (c: Context): boolean => {
	if (c.res.status === 401) return true;
	return c.res.status === 403 && c.get("actor") === undefined;
};

// In-process counts for when no shared store is given: one count per key, restarting when its window ends.
const memoryCountsCreate = (windowMs: number): Store => {
	const counts = new Map<string, ClientRateLimitInfo>();
	return {
		decrement: (key) => {
			const entry = counts.get(key);
			if (entry)
				counts.set(key, {
					...entry,
					totalHits: Math.max(0, entry.totalHits - 1),
				});
		},
		increment: (key) => {
			const now = Date.now();
			const entry = counts.get(key);
			const live = entry?.resetTime && entry.resetTime.getTime() > now;
			const next: ClientRateLimitInfo = live
				? { ...entry, totalHits: entry.totalHits + 1 }
				: { resetTime: new Date(now + windowMs), totalHits: 1 };
			counts.set(key, next);
			return next;
		},
		init: () => undefined,
		resetKey: (key) => {
			counts.delete(key);
		},
	};
};
