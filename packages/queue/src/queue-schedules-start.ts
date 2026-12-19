import { type Queue, queueBossGet } from "./queue.ts";
import { queueJobRun } from "./queue-job-run.ts";
import { queueLoggerDefault as logger } from "./queue-logger-default.ts";
import { queueScheduleOverride, type Schedule } from "./queue-schedule.ts";
import { queueSlotsGet } from "./queue-slots.ts";

/** What `queueSchedulesStart` takes. */
export type QueueSchedulesStartOptions = {
	/** The entry point's ENV, for the `off` overrides. */
	env: object;
	/** The Worker's queue, from `queueCreate`. */
	queue: Queue;
	/** The Schedules to run. */
	schedules: readonly Schedule[];
};

/**
 * Starts running each Schedule (Worker process only). It changes nothing in the database: a
 * Schedule that queueSchedulesSync has not added there is not started, with a warning, since it
 * would never fire. One turned `off` is skipped silently. The cron overrides are not read here:
 * they act where queueSchedulesSync runs.
 */
export const queueSchedulesStart = async ({
	env,
	queue,
	schedules,
}: QueueSchedulesStartOptions): Promise<void> => {
	const boss = queueBossGet(queue, "queueSchedulesStart");
	const slots = queueSlotsGet(queue);
	for (const schedule of schedules) {
		if (queueScheduleOverride(env, schedule.name) === "off") {
			continue;
		}
		const held = await boss.getSchedules(schedule.name);
		if (held.length === 0) {
			logger().warn(
				{ schedule: schedule.name },
				"Schedule is not in the database; it will not run until migrate runs",
			);
			continue;
		}
		await boss.work(schedule.name, async (jobs) => {
			for (const job of jobs) {
				// A run counts toward the process's `concurrency`, like an Event.
				await slots.run(job.signal, () =>
					queueJobRun({ queueName: schedule.name, job, work: schedule.run }),
				);
			}
		});
	}
};
