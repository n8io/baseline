import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import {
	type Queue,
	queueSchedulesStart,
	queueSchedulesSync,
} from "./index.ts";
import { queueLoggerDefault } from "./queue-logger-default.ts";
import { queueSchedulesTestDatabase } from "./queue-schedules-test-database.ts";

const database = queueSchedulesTestDatabase();
const { bossGet, held, schedule, worker } = database;

const working = (queue: Queue): string[] =>
	bossGet(queue)
		.getWipData()
		.map((wip) => wip.name);

describe("queueSchedulesStart", () => {
	it("starts a worker for each schedule the database holds", async () => {
		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env: {},
			schedules: [schedule("foo.stale-archive")],
		});
		const queue = await worker();

		await queueSchedulesStart({
			env: {},
			queue,
			schedules: [schedule("foo.stale-archive")],
		});

		expect(working(queue)).toContain("foo.stale-archive");
	});

	it("during a rollout, a worker that does not declare a schedule leaves it in place", async () => {
		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env: {},
			schedules: [schedule("foo.stale-archive"), schedule("foo.report-send")],
		});
		const old = await worker();

		// The previous version boots late: it knows one Schedule less, another cron, and has one off.
		await queueSchedulesStart({
			env: { SCHEDULE_FOO_STALE_ARCHIVE: "off" },
			queue: old,
			schedules: [schedule("foo.stale-archive", "0 9 * * *")],
		});

		expect(await held()).toEqual({
			"foo.report-send": "0 3 * * *",
			"foo.stale-archive": "0 3 * * *",
			"queue.inbox-prune": "0 4 * * *",
		});
		expect(working(old)).not.toContain("foo.stale-archive");
	});

	it("warns about a schedule the database does not hold, and does not start it", async () => {
		using warn = loggerTestRecord({
			logger: queueLoggerDefault(),
			method: "warn",
		});
		const queue = await worker();

		await queueSchedulesStart({
			env: {},
			queue,
			schedules: [schedule("foo.stale-archive")],
		});

		expect(warn.calls).toEqual([
			[
				{ schedule: "foo.stale-archive" },
				"Schedule is not in the database; it will not run until migrate runs",
			],
		]);
		expect(working(queue)).not.toContain("foo.stale-archive");
		expect(await held()).toEqual({ "queue.inbox-prune": "0 4 * * *" });
	});

	it("skips a schedule that is turned off, without a warning", async () => {
		using warn = loggerTestRecord({
			logger: queueLoggerDefault(),
			method: "warn",
		});
		const queue = await worker();

		await queueSchedulesStart({
			env: { SCHEDULE_FOO_STALE_ARCHIVE: "off" },
			queue,
			schedules: [schedule("foo.stale-archive")],
		});

		expect(warn.calls).toEqual([]);
		expect(working(queue)).not.toContain("foo.stale-archive");
	});
});
