import type { Logger } from "@n8io/baseline-logger";
import {
	sharedIntegerAssert,
	sharedLazy,
	sharedWarnThrottle,
} from "@n8io/baseline-shared";
import { type Counter, metrics } from "@opentelemetry/api";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { cacheLoggerDefault as logger } from "./cache-logger-default.ts";
import { cacheScope } from "./cache-scope.ts";

/**
 * A typed cache for one kind of value, keyed by id. Unless it was made with
 * `onStoreError: "throw"`, no call rejects because the store failed.
 */
export type Cache<T> = {
	/**
	 * Stores a value you just read from the source, only when the id holds no entry and was not
	 * invalidated in the last `tombstoneMs`. A read that began before a write therefore cannot
	 * put the old value back after the write's `invalidate`.
	 */
	fill(id: string, value: T): Promise<void>;
	get(id: string): Promise<T | undefined>;
	/** Call after every write to the source: drops the entry and blocks fills for `tombstoneMs`. */
	invalidate(id: string): Promise<void>;
};

/** A cache that knows each value's id: `fill` takes the value alone. */
export type CacheKeyed<T> = Omit<Cache<T>, "fill"> & {
	fill(value: T): Promise<void>;
};

/**
 * Where entries live: raw JSON strings by key, each with a TTL. An entry point picks one
 * (`cacheStoreRedisCreate`, `cacheStoreMemoryCreate`) and every cache is built on it.
 */
export type CacheStore = {
	get(key: string): Promise<string | undefined>;
	/** Replaces whatever the key holds. */
	set(entry: CacheStoreEntry): Promise<void>;
	/** Writes only when the key holds nothing (Redis `SET NX`): atomic across processes. */
	setIfAbsent(entry: CacheStoreEntry): Promise<void>;
};

/** One entry written to a `CacheStore`. */
export type CacheStoreEntry = { json: string; key: string; ttlMs: number };

/** What `cacheCreate` takes for a cache whose `fill` takes an id and a value. */
export type CacheOptions<T> = {
	/** Never set here: `CacheKeyedOptions` has it, and its absence picks this overload. */
	keyOf?: undefined;
	/** The logger for store failures. Defaults to the shared logger; a test passes its own. */
	logger?: Pick<Logger, "warn">;
	/** The clock, in ms. Defaults to `Date.now`; a test passes its own. */
	now?: () => number;
	/**
	 * What a store error or timeout does. "miss" (the default) keeps the caller serving: a failed
	 * get is a miss, and a failed fill or invalidate is logged and counted. "throw" rejects the call.
	 */
	onStoreError?: "miss" | "throw" | null;
	/** Keys are `<prefix>:<id>`, so caches on one store stay apart. */
	prefix: string;
	/** Any Standard Schema (https://standardschema.dev): a Zod, Valibot or ArkType schema as it is. */
	schema: StandardSchemaV1<unknown, T>;
	/**
	 * How long `invalidate` blocks fills for the id, in ms. Set it to about twice the longest
	 * source read, so a read that began before the write cannot land after the block ends.
	 * Defaults to 5 000.
	 */
	tombstoneMs?: number | null;
	/** How long an entry lives, in ms. Defaults to 60 000. */
	ttlMs?: number | null;
};

/** What `cacheCreate` takes for a cache whose values carry their own id. */
export type CacheKeyedOptions<T> = Omit<CacheOptions<T>, "keyOf"> & {
	/** The id a value is stored under. */
	keyOf: (value: T) => string;
};

const cacheTtlMsDefault = 60_000;

const cacheTombstoneMsDefault = 5000;

// Not JSON, so no schema reads it as a value; `get` reads it as a miss.
const cacheTombstone = "tombstone";

const cacheWarnIntervalMs = 30_000;

// Taken on first use, after the telemetry preload has registered the meter provider.
const cacheStoreErrorsCounter = sharedLazy(
	(): Counter =>
		metrics.getMeter(cacheScope).createCounter("baseline.cache.store_errors", {
			description: "Cache store calls that failed and were not rethrown",
			unit: "{call}",
		}),
);

const cacheJsonParse = (json: string): unknown => {
	try {
		return JSON.parse(json);
	} catch {
		return undefined;
	}
};

/**
 * A cache for one kind of value on any store: key `<prefix>:<id>`, JSON,
 * validated by the schema on read. An entry that fails it (an older deploy may have
 * written it) counts as a miss. So does a store that fails, unless `onStoreError` is "throw".
 * Throws `TypeError` on a `ttlMs` or `tombstoneMs` that is not a positive integer, an empty `prefix` or an unknown
 * `onStoreError`.
 */
export function cacheCreate<T>(
	store: CacheStore,
	options: CacheKeyedOptions<T>,
): CacheKeyed<T>;
/**
 * A cache for one kind of value on any store, whose `fill` takes an id and a value: key
 * `<prefix>:<id>`, JSON, validated by the schema on read. An entry that fails it counts as a miss.
 * So does a store that fails, unless `onStoreError` is "throw". Throws `TypeError` on a `ttlMs` or
 * `tombstoneMs` that is not a positive integer, an empty `prefix` or an unknown `onStoreError`.
 */
export function cacheCreate<T>(
	store: CacheStore,
	options: CacheOptions<T>,
): Cache<T>;
export function cacheCreate<T>(
	store: CacheStore,
	options: CacheOptions<T> | CacheKeyedOptions<T>,
): Cache<T> | CacheKeyed<T> {
	const cache = cacheByIdCreate(store, options);
	const { keyOf } = options;
	if (keyOf === undefined) return cache;
	return {
		fill: (value: T) => cache.fill(keyOf(value), value),
		get: cache.get,
		invalidate: cache.invalidate,
	};
}

const cacheByIdCreate = <T>(
	store: CacheStore,
	options: Omit<CacheOptions<T>, "keyOf">,
): Cache<T> => {
	const { prefix, schema } = options;
	const now = options.now ?? Date.now;
	const log = options.logger ?? logger();
	const onStoreError = options.onStoreError ?? "miss";
	const ttlMs = options.ttlMs ?? cacheTtlMsDefault;
	const tombstoneMs = options.tombstoneMs ?? cacheTombstoneMsDefault;
	if (prefix === "") {
		throw new TypeError("cacheCreate: prefix must not be empty");
	}
	sharedIntegerAssert({
		caller: "cacheCreate",
		min: 1,
		name: "ttlMs",
		value: ttlMs,
	});
	sharedIntegerAssert({
		caller: "cacheCreate",
		min: 1,
		name: "tombstoneMs",
		value: tombstoneMs,
	});
	if (onStoreError !== "miss" && onStoreError !== "throw") {
		throw new TypeError(
			`cacheCreate: onStoreError must be "miss" or "throw", found ${JSON.stringify(onStoreError)}`,
		);
	}
	const key = (id: string): string => `${prefix}:${id}`;
	// Ids whose invalidate failed, with when the entry the store may still hold has expired.
	// Until then this process reads them as misses, so it never serves a value it tried to replace.
	const staleUntil = new Map<string, number>();
	const warnThrottled = sharedWarnThrottle({
		intervalMs: cacheWarnIntervalMs,
		now,
	});

	// Counts every failure and warns once per 30 s, so an outage is not one line per call.
	const storeFailed = (operation: string, err: unknown): void => {
		if (onStoreError === "throw") throw err;
		cacheStoreErrorsCounter().add(1, {
			"baseline.cache.operation": operation,
			"baseline.cache.prefix": prefix,
		});
		warnThrottled((unlogged) => {
			log.warn(
				{ err, operation, prefix, unlogged },
				"Cache store failed; serving without the cache",
			);
		});
	};

	const staleMark = (id: string): void => {
		const at = now();
		// Oldest first: every mark lasts ttlMs, so the first live one ends the sweep.
		for (const [staleId, until] of staleUntil) {
			if (until > at) break;
			staleUntil.delete(staleId);
		}
		staleUntil.delete(id);
		staleUntil.set(id, at + ttlMs);
	};

	return {
		fill: async (id, value) => {
			const json = JSON.stringify(value);
			try {
				await store.setIfAbsent({ json, key: key(id), ttlMs });
			} catch (err) {
				storeFailed("fill", err);
			}
		},
		get: async (id) => {
			if ((staleUntil.get(id) ?? 0) > now()) return undefined;
			let json: string | undefined;
			try {
				json = await store.get(key(id));
			} catch (err) {
				storeFailed("get", err);
			}
			if (json === undefined || json === cacheTombstone) return undefined;
			const result = await schema["~standard"].validate(cacheJsonParse(json));
			return result.issues === undefined ? result.value : undefined;
		},
		invalidate: async (id) => {
			try {
				await store.set({
					json: cacheTombstone,
					key: key(id),
					ttlMs: tombstoneMs,
				});
			} catch (err) {
				storeFailed("invalidate", err);
				staleMark(id);
			}
		},
	};
};
