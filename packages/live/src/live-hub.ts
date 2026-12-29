import type { Logger } from "@n8io/baseline-logger";
import { sharedLazy, sharedWarnThrottle } from "@n8io/baseline-shared";
import { type Counter, metrics } from "@opentelemetry/api";
import { liveLoggerDefault as logger } from "./live-logger-default.ts";
import { liveScope } from "./live-scope.ts";

/** What changed, never the data itself: the page reruns its loaders to read it. */
export type LiveUpdate = { type: string; id: string };

/**
 * Sends Live updates to every open stream for their (channel, id), on this instance and every
 * other one its transport reaches. Made by `liveHubRedisCreate` or `liveHubMemoryCreate`.
 */
export type LiveHub = {
	/**
	 * Best effort: resolves once the update is handed over, and also when it could not be (the
	 * failure is logged and counted). It never rejects, so call it after commit with no catch.
	 */
	send(channel: string, update: LiveUpdate): Promise<void>;
	/** Ends every open stream (each asks its page to reconnect), then closes the transport. */
	close(): Promise<void>;
	/** Calls close(), so `await using` closes the hub when its block ends. */
	[Symbol.asyncDispose](): Promise<void>;
};

/** Called with each Live update for one (channel, id). */
type LiveListener = (update: LiveUpdate) => void;

/** What `liveStreamCreate` needs from a hub beyond its public send and close. */
type LiveHubStreams = {
	isClosed(): boolean;
	// Resolves once updates for (channel, id) reach `listener`; returns the unlisten. From
	// then until the unlisten, `resync` runs each time updates may have been lost.
	listen(input: {
		channel: string;
		id: string;
		listener: LiveListener;
		resync: () => void;
	}): Promise<() => void>;
	// Counts one more open stream for `owner` and returns the release, or undefined when `owner`
	// already has `max` open on this instance.
	reserve(owner: string, max: number): (() => void) | undefined;
	// Logs a stream's failed subscribe, once per 30 s across the hub's streams.
	subscribeFailed(err: unknown): void;
	// Registers a stream's end, which close() calls and awaits; returns the unregister.
	track(end: () => Promise<void>): () => void;
};

/** How a hub moves JSON messages between instances (Redis pub/sub, or in process). */
export type LiveTransport = {
	publish(channel: string, message: string): Promise<void>;
	// Delivers every message later published to `channel`. Called once per channel.
	subscribe(channel: string, deliver: (message: string) => void): Promise<void>;
	close(): Promise<void>;
	// Takes what to call each time messages may have been lost, such as after a reconnect.
	// A transport that loses none leaves it out.
	resyncListen?(resync: () => void): void;
};

export const liveHubWarnIntervalMs = 30_000;

// Taken on first use, after the telemetry preload has registered the meter provider.
const liveSendsFailedCounter = sharedLazy(
	(): Counter =>
		metrics.getMeter(liveScope).createCounter("baseline.live.sends_failed", {
			description: "Live updates the transport could not send",
			unit: "{update}",
		}),
);

const liveHubStreamsByHub = new WeakMap<LiveHub, LiveHubStreams>();

/** The streams side of a hub; throws a TypeError for a hub this Package did not make. */
export const liveHubStreams = (
	liveHub: LiveHub,
	caller: string,
): LiveHubStreams => {
	const streams = liveHubStreamsByHub.get(liveHub);
	if (streams === undefined) {
		throw new TypeError(
			`${caller}: liveHub must come from liveHubRedisCreate or liveHubMemoryCreate`,
		);
	}
	return streams;
};

// Another deploy may publish; take only { type, id } strings and drop the rest.
const liveUpdateParse = (message: string): LiveUpdate | undefined => {
	try {
		const parsed: unknown = JSON.parse(message);
		if (typeof parsed !== "object" || parsed === null) return undefined;
		if (!("id" in parsed && "type" in parsed)) return undefined;
		const { id, type } = parsed;
		return typeof type === "string" && typeof id === "string"
			? { id, type }
			: undefined;
	} catch {
		return undefined;
	}
};

/**
 * One hub per instance: sends through the transport and fans each received
 * update out to this instance's streams for its (channel, id).
 */
export const liveHubCreate = (
	transport: LiveTransport,
	options: { logger?: Pick<Logger, "warn">; now?: () => number } = {},
): LiveHub => {
	const now = options.now ?? Date.now;
	const log = options.logger ?? logger();
	const listeners = new Map<string, Set<LiveListener>>();
	const subscriptions = new Map<string, Promise<void>>();
	const ends = new Set<() => Promise<void>>();
	const resyncs = new Set<() => void>();
	const owned = new Map<string, number>();
	let closed = false;
	const warnThrottled = sharedWarnThrottle({
		intervalMs: liveHubWarnIntervalMs,
		now,
	});

	const errorThrottled = sharedWarnThrottle({
		intervalMs: liveHubWarnIntervalMs,
		now,
	});

	transport.resyncListen?.(() => {
		for (const resync of resyncs) resync();
	});

	// Counts every failure and warns once per 30 s, so an outage is not one line per send.
	const sendFailed = (channel: string, err: unknown): void => {
		liveSendsFailedCounter().add(1, { "baseline.live.channel": channel });
		warnThrottled((unlogged) => {
			log.warn(
				{ channel, err, unlogged },
				"Live update not sent; subscribers on that channel miss it",
			);
		});
	};

	const key = (channel: string, id: string): string =>
		JSON.stringify([channel, id]);

	const deliver =
		(channel: string) =>
		(message: string): void => {
			const update = liveUpdateParse(message);
			if (update === undefined) {
				log.warn({ channel }, "Malformed Live update received; it is dropped");
				return;
			}
			for (const listener of listeners.get(key(channel, update.id)) ?? []) {
				listener(update);
			}
		};

	const subscribe = (channel: string): Promise<void> => {
		let subscription = subscriptions.get(channel);
		if (subscription === undefined) {
			subscription = transport.subscribe(channel, deliver(channel));
			subscriptions.set(channel, subscription);
			// A failed subscribe is retried by the next stream.
			subscription.catch(() => subscriptions.delete(channel));
		}
		return subscription;
	};

	const close = async (): Promise<void> => {
		if (closed) return;
		closed = true;
		await Promise.all([...ends].map((end) => end()));
		await transport.close();
	};
	const liveHub: LiveHub = {
		close,
		[Symbol.asyncDispose]: close,
		send: async (channel, { id, type }) => {
			try {
				await transport.publish(channel, JSON.stringify({ id, type }));
			} catch (err) {
				sendFailed(channel, err);
			}
		},
	};

	liveHubStreamsByHub.set(liveHub, {
		isClosed: () => closed,
		listen: async ({ channel, id, listener, resync }) => {
			await subscribe(channel);
			const listenerKey = key(channel, id);
			let set = listeners.get(listenerKey);
			if (set === undefined) {
				set = new Set();
				listeners.set(listenerKey, set);
			}
			const own = set;
			own.add(listener);
			resyncs.add(resync);
			return () => {
				resyncs.delete(resync);
				own.delete(listener);
				if (own.size === 0 && listeners.get(listenerKey) === own) {
					listeners.delete(listenerKey);
				}
			};
		},
		reserve: (owner, max) => {
			const open = owned.get(owner) ?? 0;
			if (open >= max) return undefined;
			owned.set(owner, open + 1);
			let released = false;
			return () => {
				if (released) return;
				released = true;
				const left = (owned.get(owner) ?? 1) - 1;
				if (left <= 0) owned.delete(owner);
				else owned.set(owner, left);
			};
		},
		subscribeFailed: (err) => {
			errorThrottled((unlogged) => {
				logger().error(
					{ err, unlogged: unlogged || undefined },
					"Live stream failed to subscribe; its client gets no updates",
				);
			});
		},
		track: (end) => {
			ends.add(end);
			return () => {
				ends.delete(end);
			};
		},
	});
	return liveHub;
};
