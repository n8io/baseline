import { sharedWarnThrottle } from "@n8io/baseline-shared";
import type { PgBoss } from "pg-boss";
import { queueField } from "./queue-field.ts";
import { queueLoggerDefault as logger } from "./queue-logger-default.ts";

// pg-boss's code for a poll of a queue that is no longer there.
const queueGoneCode = "PGBOSS_QUEUE_NOT_FOUND";

/**
 * pg-boss hands most background failures over as plain objects, which a logger and error tracking
 * print without a message or a stack: each becomes an Error with the same message, stack and
 * code, and what pg-boss sent as its cause.
 */
export const queueErrorWrap = (error: unknown): Error => {
	if (error instanceof Error) {
		return error;
	}
	const code = queueField(error, "code");
	const message = queueField(error, "message");
	const stack = queueField(error, "stack");
	const wrapped: Error & { code?: unknown } = new Error(
		typeof message === "string"
			? message
			: "Queue error; the queue keeps polling and logs this at most once per 30 s",
		{ cause: error },
	);
	if (typeof stack === "string") {
		wrapped.stack = stack;
	}
	if (code !== undefined) {
		wrapped.code = code;
	}
	return wrapped;
};

const queueErrorFields = (error: unknown, name: string | undefined) => ({
	err: queueErrorWrap(error),
	...(name !== undefined && { queue: name }),
});

// How often one queue's failures are logged: when polls fail, they fail every 2 s for every Worker.
const queueErrorLogEveryMs = 30_000;

const connectionLostCodes: readonly unknown[] = [
	"57P01",
	"57P03",
	"EAI_AGAIN",
	"ECONNREFUSED",
	"ECONNRESET",
	"ETIMEDOUT",
];

// pg gives these failures no code.
const connectionLostMessages = [
	"connection terminated due to connection timeout",
	"connection terminated unexpectedly",
	"terminating connection due to administrator command",
	"timeout exceeded when trying to connect",
];

const queueErrorIsConnectionLost = (error: unknown): boolean => {
	const message = String(queueField(error, "message")).toLowerCase();
	return (
		connectionLostCodes.includes(queueField(error, "code")) ||
		connectionLostMessages.some((lost) => message.includes(lost))
	);
};

const outageErrorAfterMs = 120_000;
const outageOverAfterMs = 60_000;

// Follows lost connections across every queue, as they share one Postgres. Returns how long it has
// been unreachable the first time that passes the limit, and null at every other failure.
const queueOutageCreate = () => {
	let lastAt = -Infinity;
	let reported = false;
	let startedAt = 0;
	return (at: number): number | null => {
		if (at - lastAt >= outageOverAfterMs) {
			reported = false;
			startedAt = at;
		}
		lastAt = at;
		if (reported || at - startedAt <= outageErrorAfterMs) {
			return null;
		}
		reported = true;
		return at - startedAt;
	};
};

// A throttle per queue, so one queue's failures never hide another's.
const queueErrorThrottleCreate = (now: () => number) => {
	const throttles = new Map<
		string | undefined,
		ReturnType<typeof sharedWarnThrottle>
	>();
	return (name: string | undefined, log: () => void): void => {
		const throttle =
			throttles.get(name) ??
			sharedWarnThrottle({ intervalMs: queueErrorLogEveryMs, now });
		throttles.set(name, throttle);
		throttle(log);
	};
};

const queueConnectionLostHandleCreate = (now: () => number) => {
	const outage = queueOutageCreate();
	const throttled = queueErrorThrottleCreate(now);
	return (error: unknown, name: string | undefined): void => {
		const unreachableMs = outage(now());
		if (unreachableMs !== null) {
			logger().error(
				{
					err: queueErrorWrap(error),
					unreachableSeconds: Math.round(unreachableMs / 1000),
				},
				"Postgres has been unreachable for over 2 minutes; the queue keeps polling",
			);
			return;
		}
		throttled(name, () =>
			logger().warn(
				queueErrorFields(error, name),
				"Queue lost its Postgres connection; it keeps polling and logs this at most once per 30 s",
			),
		);
	};
};

/**
 * Logs what pg-boss reports in the background. A worker whose queue is gone (queueMigrate removed
 * it under a process that still works it) stops polling it and says so once, instead of failing
 * the same poll until the process restarts. A lost connection is a warning, as the Worker recovers
 * by itself, until it has lasted long enough to be an outage.
 */
export const queueErrorHandleCreate = ({
	boss,
	now,
}: {
	boss: PgBoss;
	now: () => number;
}) => {
	const connectionLostHandle = queueConnectionLostHandleCreate(now);
	const throttled = queueErrorThrottleCreate(now);
	return (error: unknown): void => {
		const code = queueField(error, "code");
		const queue = queueField(error, "queue");
		const name = typeof queue === "string" ? queue : undefined;
		if (code === queueGoneCode && name !== undefined) {
			logger().warn(
				{ queue: name },
				"Queue was removed; this worker stops polling it",
			);
			boss.offWork(name, { wait: false }).catch((err: unknown) => {
				logger().warn(
					{ err },
					"Queue worker could not stop polling a removed queue; it keeps raising errors until it restarts",
				);
			});
			return;
		}
		if (queueErrorIsConnectionLost(error)) {
			connectionLostHandle(error, name);
			return;
		}
		throttled(name, () =>
			logger().error(
				queueErrorFields(error, name),
				"Queue error; the queue keeps polling and logs this at most once per 30 s",
			),
		);
	};
};
