import { type Counter, type Gauge, metrics } from "@opentelemetry/api";
import type { PgBoss } from "pg-boss";
import { queueLoggerDefault as logger } from "./queue-logger-default.ts";
import {
	type QueueOrderedBlocked,
	queueOrderedBlockedKeysRead,
	queueOrderedName,
} from "./queue-ordered.ts";
import { queueScope } from "./queue-scope.ts";

// What error tracking groups a blocked key under. Its message names the Consumer (its queueName) but
// no key and no Event data, which go in log fields, so one Consumer's blocked keys read alike.
class QueueBlockedKeyError extends Error {
	override readonly name = "QueueBlockedKeyError";
	constructor(consumer: string) {
		super(`An Event key of ${consumer} is blocked until released`);
	}
}

// A blocked key the queue let go by itself: its failed Event outlived the queue's deletion time.
class QueueBlockedKeyExpiredError extends Error {
	override readonly name = "QueueBlockedKeyExpiredError";
	constructor() {
		super(
			"A blocked Event was deleted unreleased; its key moved on without it",
		);
	}
}

type QueueOrderedInstruments = {
	age: Gauge;
	expired: Counter;
	keys: Gauge;
	waiting: Gauge;
};

let instruments: QueueOrderedInstruments | undefined;

// Taken on first use, after the telemetry preload has registered the meter provider.
const queueOrderedInstrumentsGet = (): QueueOrderedInstruments => {
	if (instruments === undefined) {
		const meter = metrics.getMeter(queueScope);
		instruments = {
			age: meter.createGauge("baseline.queue.blocked_key.age", {
				description: "Age of the oldest blocked Event key",
				unit: "s",
			}),
			expired: meter.createCounter("baseline.queue.blocked_key.expirations", {
				description:
					"Blocked Event keys the queue let go by deleting their failed Event unreleased",
				unit: "{expiration}",
			}),
			keys: meter.createGauge("baseline.queue.blocked_key.count", {
				description: "Event keys held back by an Event that failed for good",
				unit: "{key}",
			}),
			waiting: meter.createGauge(
				"baseline.queue.blocked_key.waiting_event.count",
				{
					description: "Events waiting behind blocked Event keys",
					unit: "{event}",
				},
			),
		};
	}
	return instruments;
};

type QueueOrderedTracked = {
	consumer: string;
	deleteAt: Date;
	id: string;
	key: string;
	loggedAt: number;
	since: Date;
	warned: boolean;
};

type QueueOrderedTotal = { count: number; oldest: number; waiting: number };

// Adds a blocked key to its Consumer's count, oldest time and waiting Events.
const queueOrderedTotalAdd = ({
	now,
	row,
	totals,
}: {
	now: number;
	row: QueueOrderedBlocked;
	totals: Map<string, QueueOrderedTotal>;
}): void => {
	const total = totals.get(row.consumer) ?? {
		count: 0,
		oldest: now,
		waiting: 0,
	};
	totals.set(row.consumer, {
		count: total.count + 1,
		oldest: Math.min(total.oldest, row.since.getTime()),
		waiting: total.waiting + row.waiting,
	});
};

// Notes a blocked key, logging it when it is new, a day on, or a day from its deletion; gives its id.
const queueOrderedTrack = ({
	now,
	remindMs,
	row,
	tracked,
}: {
	now: number;
	remindMs: number;
	row: QueueOrderedBlocked;
	tracked: Map<string, QueueOrderedTracked>;
}): string => {
	const { consumer, deleteAt, id: jobId, key, since } = row;
	// The key may hold any character, so the pair is told apart by JSON.
	const id = JSON.stringify([consumer, key]);
	// A new deadline is a new failure (released, then failed again between two checks).
	const known = tracked.get(id);
	const entry =
		known?.id === jobId && known.deleteAt.getTime() === deleteAt.getTime()
			? known
			: {
					consumer,
					deleteAt,
					id: jobId,
					key,
					loggedAt: -Infinity,
					since,
					warned: false,
				};
	tracked.set(id, entry);
	const fields = { deleteAt, key, queue: consumer, since };
	if (now - entry.loggedAt >= remindMs) {
		entry.loggedAt = now;
		logger().error(
			{ ...fields, err: new QueueBlockedKeyError(consumer) },
			"Event key is blocked until released; its later Events wait",
		);
	}
	if (!entry.warned && deleteAt.getTime() - now <= remindMs) {
		entry.warned = true;
		logger().warn(
			fields,
			"Event key is still blocked; the queue deletes its failed Event from deleteAt unless it is released first",
		);
	}
	return id;
};

// Forgets the keys no longer blocked, and logs and counts those the queue deleted unreleased.
const queueOrderedExpiredLog = async ({
	boss,
	expired,
	now,
	seen,
	tracked,
}: {
	boss: PgBoss;
	expired: Counter;
	now: number;
	seen: Set<string>;
	tracked: Map<string, QueueOrderedTracked>;
}): Promise<void> => {
	for (const [id, entry] of tracked) {
		if (seen.has(id)) {
			continue;
		}
		tracked.delete(id);
		if (now < entry.deleteAt.getTime()) {
			continue;
		}
		// A retried Event keeps its row; only a deleted one is gone.
		const row = await boss
			.getDb()
			.executeSql("SELECT 1 FROM queue.job WHERE name = $1 AND id = $2", [
				queueOrderedName(entry.consumer),
				entry.id,
			]);
		if (row.rows.length === 0) {
			// Counted first, so a failing log call cannot lose the count.
			expired.add(1, { "messaging.destination.name": entry.consumer });
			logger().error(
				{
					deleteAt: entry.deleteAt,
					err: new QueueBlockedKeyExpiredError(),
					key: entry.key,
					queue: entry.consumer,
					since: entry.since,
				},
				"Blocked Event was deleted unreleased; its key moved on without it",
			);
		}
	}
};

const queueOrderedGaugesRecord = ({
	consumers,
	instruments: { age, keys, waiting },
	now,
	totals,
}: {
	consumers: Set<string>;
	instruments: QueueOrderedInstruments;
	now: number;
	totals: Map<string, QueueOrderedTotal>;
}): void => {
	for (const consumer of consumers) {
		const total = totals.get(consumer);
		const attributes = { "messaging.destination.name": consumer };
		keys.record(total?.count ?? 0, attributes);
		age.record(
			total === undefined ? 0 : Math.round((now - total.oldest) / 1000),
			attributes,
		);
		waiting.record(total?.waiting ?? 0, attributes);
	}
};

const dayMs = 86_400_000;

/**
 * Looks for blocked keys once a minute in a Worker: an Event the queue fails by itself (a dead
 * Worker or a fetch out of time, five times over) blocks its key with no log line of its own.
 * Every Worker that sees a blocked key logs it at error level with an err, so it reaches error
 * tracking, and again each day it stays blocked. From a day before its deleteAt it also warns, and
 * once the queue has deleted its failed Event, it logs at error and counts it. A key released by
 * retry logs nothing more, and by give-up nothing either when before deleteAt; a give-up after it
 * looks the same as the queue's deletion. Times are the database's, so a Worker's clock never skews
 * them, and a check that is still running skips the next. Per Consumer, gauges carry
 * the count, the oldest one's age and the Events waiting behind them until they are back at 0. A
 * check that fails is skipped: the poll loops already report a database that is down. `remindMs`
 * (a day) is both the repeat and the warning's lead; tests shorten it. `clock` reads the time the
 * checks compare against (ms since the epoch), the database's by default; a test passes its own
 * to move time on without waiting for it. Returns what stops the checks.
 */
export const queueOrderedBlockedKeysWatch = (
	boss: PgBoss,
	timing?: {
		checkMs?: number | null;
		clock?: (() => Promise<number>) | null;
		remindMs?: number | null;
	} | null,
): (() => void) => {
	const checkMs = timing?.checkMs ?? 60_000;
	const remindMs = timing?.remindMs ?? dayMs;
	const clock =
		timing?.clock ??
		(async (): Promise<number> => {
			const { rows } = await boss.getDb().executeSql("SELECT now() AS now");
			const [row]: { now: Date }[] = rows;
			return row?.now.getTime() ?? Number.NaN;
		});
	const tracked = new Map<string, QueueOrderedTracked>();
	const consumers = new Set<string>();
	const check = async (): Promise<void> => {
		const now = await clock();
		const blocked = await queueOrderedBlockedKeysRead(boss);
		const totals = new Map<string, QueueOrderedTotal>();
		const seen = new Set<string>();
		for (const row of blocked) {
			consumers.add(row.consumer);
			queueOrderedTotalAdd({ now, row, totals });
			seen.add(queueOrderedTrack({ now, remindMs, row, tracked }));
		}
		const instruments = queueOrderedInstrumentsGet();
		await queueOrderedExpiredLog({
			boss,
			expired: instruments.expired,
			now,
			seen,
			tracked,
		});
		queueOrderedGaugesRecord({ consumers, instruments, now, totals });
	};
	let checking = false;
	const timer = setInterval(() => {
		if (checking) {
			return;
		}
		checking = true;
		check()
			.catch((err: unknown) => {
				logger().warn(
					{ err },
					"Queue blocked-key check failed; it runs again on the next interval",
				);
			})
			.finally(() => {
				checking = false;
			});
	}, checkMs);
	// Never the reason the process stays up.
	timer.unref();
	return () => clearInterval(timer);
};
