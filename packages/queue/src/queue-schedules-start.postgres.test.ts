import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { ok } from "@n8io/baseline-result";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	type Queue,
	queueCreate,
	queueMigrate,
	queueScheduleCreate,
	queueSchedulesStart,
	queueSchedulesSync,
} from "./index.ts";
import { queueBossGet } from "./queue.ts";
import { queueLoggerDefault } from "./queue-logger-default.ts";

// The tests are the caller here.
const bossGet = (queue: Queue) => queueBossGet(queue, "test");

let databaseUrl: string;
let pgPool: pg.Pool;
const queues: Queue[] = [];

const schedule = (name: string, cron = "0 3 * * *") =>
	queueScheduleCreate({ name, cron, run: async () => ok(undefined) });

const worker = async (): Promise<Queue> => {
	const queue = await queueCreate({ pgPool, role: "worker" });
	queues.push(queue);
	return queue;
};

// The Schedules the database holds, by name, as the cron of each.
const held = async (): Promise<Record<string, string>> => {
	const { rows } = await pgPool.query<{ name: string; cron: string }>(
		"SELECT name, cron FROM queue.schedule",
	);
	return Object.fromEntries(rows.map((row) => [row.name, row.cron]));
};

const working = (queue: Queue): string[] =>
	bossGet(queue)
		.getWipData()
		.map((wip) => wip.name);

beforeEach(async () => {
	for (const queue of queues.splice(0)) {
		await queue.close();
	}
	await pgPool?.end();
	databaseUrl = await postgresTestDatabaseCreate();
	await queueMigrate({ databaseUrl });
	pgPool = new pg.Pool({ connectionString: databaseUrl });
});

afterAll(async () => {
	for (const queue of queues.splice(0)) {
		await queue.close();
	}
	await pgPool.end();
});

describe("queueSchedulesStart", () => {
	it("starts a worker for each schedule the database holds", async () => {
		await queueSchedulesSync({
			databaseUrl,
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
			databaseUrl,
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
				"Schedule is not in the database, so it will not run: run migrate",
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
