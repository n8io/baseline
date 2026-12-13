import { describe, expect, it } from "vitest";
import { queueSchedulesSync } from "./index.ts";
import { queueSchedulesTestDatabase } from "./queue-schedules-test-database.ts";

const database = queueSchedulesTestDatabase();
const { bossGet, held, schedule, worker } = database;

describe("queueSchedulesSync", () => {
	it("adds each schedule on an exclusive queue with a dead letter", async () => {
		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env: {},
			schedules: [schedule("foo.stale-archive")],
		});

		expect(await held()).toEqual({ "foo.stale-archive": "0 3 * * *" });
		const queue = await worker();
		const [row] = await bossGet(queue).getSchedules("foo.stale-archive");
		expect(row?.options).toMatchObject({ missed: "once", tz: "UTC" });
		expect(await bossGet(queue).getQueue("foo.stale-archive")).toMatchObject({
			deadLetter: "foo.stale-archive.dead",
			policy: "exclusive",
			retryBackoff: true,
			retryDelay: 10,
			retryLimit: 4,
		});
	});

	it("needs only a name and a cron", async () => {
		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env: {},
			schedules: [{ cron: "0 3 * * *", name: "foo.stale-archive" }],
		});

		expect(await held()).toEqual({ "foo.stale-archive": "0 3 * * *" });
	});

	it("removes what is no longer in code, updates a changed cron, and keeps the package's own", async () => {
		await worker();
		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env: {},
			schedules: [schedule("foo.stale-archive"), schedule("foo.report-send")],
		});

		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env: {},
			schedules: [schedule("foo.stale-archive", "0 5 * * *")],
		});

		expect(await held()).toEqual({
			"foo.stale-archive": "0 5 * * *",
			"queue.inbox-prune": "0 4 * * *",
		});
	});

	it("applies a cron override, and off removes", async () => {
		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env: {},
			schedules: [schedule("foo.stale-archive"), schedule("foo.report-send")],
		});

		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env: {
				SCHEDULE_FOO_REPORT_SEND: "off",
				SCHEDULE_FOO_STALE_ARCHIVE: "*/5 * * * *",
			},
			schedules: [schedule("foo.stale-archive"), schedule("foo.report-send")],
		});

		expect(await held()).toEqual({ "foo.stale-archive": "*/5 * * * *" });
	});

	it("reads overrides from a typed ENV proxy, and ignores items that are not strings", async () => {
		// Like varlock's ENV: no own keys, values only through the get trap, typed items.
		const env = new Proxy(
			{},
			{
				get: (_target, name) =>
					({
						SCHEDULE_FOO_REPORT_SEND: 5,
						SCHEDULE_FOO_STALE_ARCHIVE: "*/5 * * * *",
					})[String(name)],
			},
		);
		await queueSchedulesSync({
			databaseUrl: database.databaseUrl,
			env,
			schedules: [schedule("foo.stale-archive"), schedule("foo.report-send")],
		});

		expect(await held()).toEqual({
			"foo.report-send": "0 3 * * *",
			"foo.stale-archive": "*/5 * * * *",
		});
	});

	it("throws on a bad override, naming the variable, before changing anything", async () => {
		await expect(
			queueSchedulesSync({
				databaseUrl: database.databaseUrl,
				env: { SCHEDULE_FOO_STALE_ARCHIVE: "every day" },
				schedules: [schedule("foo.report-send"), schedule("foo.stale-archive")],
			}),
		).rejects.toThrow(
			"queueSchedulesSync: env.SCHEDULE_FOO_STALE_ARCHIVE: invalid cron; use a cron string or off",
		);
		expect(await held()).toEqual({});
	});

	it("throws on a bad cron in code, naming the schedule", async () => {
		await expect(
			queueSchedulesSync({
				databaseUrl: database.databaseUrl,
				env: {},
				schedules: [schedule("foo.stale-archive", "61 * * * *")],
			}),
		).rejects.toThrow(
			"queueSchedulesSync: schedules: invalid cron for foo.stale-archive; use a cron string or off",
		);
	});
});
