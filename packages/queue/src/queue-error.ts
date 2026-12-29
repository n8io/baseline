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

// How often one queue's failures are logged. During a Postgres outage every poll of every Worker
// fails, every 2 s; the first failure says so and the rest add nothing.
const queueErrorLogEveryMs = 30_000;

/**
 * Logs what pg-boss reports in the background. A worker whose queue is gone (queueMigrate removed
 * it under a process that still works it) stops polling it and says so once, instead of failing
 * the same poll until the process restarts.
 */
export const queueErrorHandleCreate = ({
	boss,
	now,
}: {
	boss: PgBoss;
	now: () => number;
}) => {
	const loggedAt = new Map<string, number>();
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
		const at = now();
		if (
			at - (loggedAt.get(name ?? "") ?? -queueErrorLogEveryMs) <
			queueErrorLogEveryMs
		) {
			return;
		}
		loggedAt.set(name ?? "", at);
		logger().error(
			{
				err: queueErrorWrap(error),
				...(name !== undefined && { queue: name }),
			},
			"Queue error; the queue keeps polling and logs this at most once per 30 s",
		);
	};
};
