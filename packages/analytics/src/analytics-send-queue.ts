import {
	sharedBreakerCreate,
	sharedPromiseIgnoreFailure,
	sharedWarnThrottle,
} from "@n8io/baseline-shared";
import { analyticsLoggerDefault as logger } from "./analytics-logger-default.ts";

// Beyond this many requests open, events wait in the queue instead of piling up sockets.
const inFlightMax = 4;
// Beyond this many waiting events, the newest is dropped instead of growing memory.
const waitingMax = 1000;
const dropWarnIntervalMs = 10_000;

/** What `analyticsSendQueueCreate` takes. */
export type AnalyticsSendQueueOptions = {
	/** The clock, in ms, for the drop warning's throttle. Defaults to `Date.now`; a test passes its own. */
	now?: (() => number) | null;
};

/** A queue that runs sends, at most 4 at once, behind a breaker; every drop is counted and warned about. */
export type AnalyticsSendQueue = {
	/** Sends what is waiting and waits for the sends in flight, then reports any drops the throttle held back. */
	drain(): Promise<void>;
	/** Runs `send` when a request slot is free. A `send` that throws, or an event that finds the queue full, is dropped and counted. */
	enqueue(send: () => Promise<void>): void;
};

/**
 * Bounds how many sends are open (4) and waiting (1000). A breaker skips sends while the vendor
 * keeps failing; a send that throws with a 4xx `status` other than 429 blames the event, not the
 * vendor, so it does not open the breaker. Drops are logged as one throttled warn that carries the count.
 */
export const analyticsSendQueueCreate = ({
	now,
}: AnalyticsSendQueueOptions = {}): AnalyticsSendQueue => {
	const breaker = sharedBreakerCreate();
	const warnThrottled = sharedWarnThrottle({
		intervalMs: dropWarnIntervalMs,
		now: now ?? Date.now,
	});
	const sending = new Set<Promise<void>>();
	const waiting: (() => Promise<void>)[] = [];
	let dropped = 0;

	const drop = (err?: unknown) => {
		dropped += 1;
		warnThrottled(() => {
			logger().warn(
				{ dropped, ...(err === undefined ? {} : { err }) },
				"Analytics events could not be kept or sent; they are dropped",
			);
			dropped = 0;
		});
	};

	const sendGuarded = async (send: () => Promise<void>) => {
		let refused: unknown;
		await breaker.run(async () => {
			try {
				await send();
			} catch (error) {
				const status: unknown =
					typeof error === "object" && error !== null && "status" in error
						? error.status
						: undefined;
				if (
					status === undefined ||
					status === 429 ||
					(typeof status === "number" && status >= 500)
				) {
					throw error;
				}
				refused = error;
			}
		});
		if (refused !== undefined) throw refused;
	};

	const pump = () => {
		while (sending.size < inFlightMax) {
			const send = waiting.shift();
			if (send === undefined) return;
			// A logger that throws must not reject `sent`: drain races on it.
			const sent = sharedPromiseIgnoreFailure({
				promise: sendGuarded(send).catch(drop),
				reason:
					"the logger is what failed, so there is nothing left to report to",
			}).finally(() => {
				sending.delete(sent);
				pump();
			});
			sending.add(sent);
		}
	};

	return {
		drain: async () => {
			while (sending.size > 0) await Promise.race(sending);
			if (dropped > 0) {
				logger().warn(
					{ dropped },
					"Analytics events could not be kept or sent; they are dropped",
				);
				dropped = 0;
			}
		},
		enqueue: (send) => {
			if (waiting.length >= waitingMax) {
				drop();
				return;
			}
			waiting.push(send);
			pump();
		},
	};
};
