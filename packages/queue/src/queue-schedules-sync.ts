import { PgBoss } from "pg-boss";
import { queueSchema } from "./queue.ts";
import { queueConnectionAssert } from "./queue-connection-assert.ts";
import { queueErrorWrap } from "./queue-error.ts";
import { queueLoggerDefault as logger } from "./queue-logger-default.ts";
import type { QueueMigrateOptions } from "./queue-migrate.ts";
import {
	queueScheduleEnvName,
	queueScheduleOverride,
	type Schedule,
} from "./queue-schedule.ts";
import { queueStopOptions } from "./queue-stop-options.ts";
import { queueWithDeadLetterCreate } from "./queue-with-dead-letter.ts";

/** Settings only pg-boss's own connection has: the same ones `queueMigrate` takes. Not exported. */
type QueueSchedulesSyncVendorOptions = NonNullable<
	QueueMigrateOptions["vendor"]
>;

/** What `queueSchedulesSync` takes. */
export type QueueSchedulesSyncOptions = {
	/** The Postgres URL, `postgres://` or `postgresql://`. */
	databaseUrl: string;
	/** The entry point's ENV: `SCHEDULE_<NAME>` overrides a cron, or turns the Schedule `off`. */
	env: object;
	/** The Schedules in code: each one's name and cron. */
	schedules: readonly Pick<Schedule, "cron" | "name">[];
	/** Settings only pg-boss's own connection has, such as `ssl`: the same ones queueMigrate takes. */
	vendor?: QueueSchedulesSyncVendorOptions | null;
};

// The Schedules to keep, each with the cron it runs on (an `env` override, or the one in code),
// every cron validated; a Schedule turned `off` is left out.
const queueSchedulesActive = ({
	boss,
	env,
	schedules,
}: {
	boss: PgBoss;
	env: object;
	schedules: QueueSchedulesSyncOptions["schedules"];
}): { cron: string; name: string }[] => {
	const active: { cron: string; name: string }[] = [];
	for (const { cron, name } of schedules) {
		const override = queueScheduleOverride(env, name);
		if (override === "off") {
			continue;
		}
		try {
			boss.previewSchedule(override ?? cron, { count: 1, from: new Date() });
		} catch (error) {
			const source =
				override === undefined
					? `schedules: invalid cron for ${name}`
					: `env.${queueScheduleEnvName(name)}: invalid cron`;
			throw new TypeError(
				`queueSchedulesSync: ${source}; use a cron string or off`,
				{ cause: error },
			);
		}
		active.push({ cron: override ?? cron, name });
	}
	return active;
};

/**
 * Makes the Schedules the database holds match the ones in code: adds each, updates its cron, and
 * removes any that is no longer listed or is turned `off`. Every cron is validated before anything
 * changes. Runs from the migrate entry, after queueMigrate, so once per rollout and with the newest
 * code: a Worker of the previous version that boots mid-rollout changes nothing. Throws a
 * TypeError at the call on a `databaseUrl` that is not a Postgres URL, a `vendor` key other than
 * `ssl`, `application_name` and `options`, or a cron (in `schedules` or an `env` override) that is
 * not valid.
 */
export const queueSchedulesSync = async (
	options: QueueSchedulesSyncOptions,
): Promise<void> => {
	const { databaseUrl, env, schedules } = options;
	const vendor = options.vendor ?? {};
	queueConnectionAssert({ caller: "queueSchedulesSync", databaseUrl, vendor });
	const boss = new PgBoss({
		...vendor,
		connectionString: databaseUrl,
		max: 2,
		migrate: false,
		registerInstance: false,
		schedule: false,
		schema: queueSchema,
		supervise: false,
	});
	boss.on("error", (error) => {
		logger().error(
			{ err: queueErrorWrap(error) },
			"Queue schedules sync error; the Schedules sync goes on or fails with this error",
		);
	});
	try {
		await boss.start();
		const active = queueSchedulesActive({ boss, env, schedules });
		for (const { cron, name } of active) {
			// exclusive: one job queued or active, so a tick while a run is active is skipped.
			await queueWithDeadLetterCreate({ boss, name, policy: "exclusive" });
			await boss.schedule(name, cron, null, { missed: "once", tz: "UTC" });
		}
		const names = new Set(active.map(({ name }) => name));
		for (const held of await boss.getSchedules()) {
			// The `queue.` namespace is the Package's own (inbox pruning).
			if (!names.has(held.name) && !held.name.startsWith("queue.")) {
				await boss.unschedule(held.name, held.key);
			}
		}
	} finally {
		await boss.stop(queueStopOptions);
	}
};
