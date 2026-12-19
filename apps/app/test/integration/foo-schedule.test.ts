import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { queueSchedulesSync } from "@n8io/baseline-queue";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { fooSchedules } from "#contexts/foo/index.ts";
import { childEnvCreate } from "../../scripts/child-env.ts";
import { integrationDatabaseCreate } from "./integration-database.ts";
import {
	productionServerBootMs,
	productionServerWorkerStart,
} from "./production-server.ts";

const execFileAsync = promisify(execFile);

const query = async <Row extends pg.QueryResultRow>(
	databaseUrl: string,
	text: string,
): Promise<Row[]> => {
	const pgClient = new pg.Client({ connectionString: databaseUrl });
	await pgClient.connect();
	try {
		return (await pgClient.query<Row>(text)).rows;
	} finally {
		await pgClient.end();
	}
};

const scheduled = (databaseUrl: string) =>
	query<{ name: string; cron: string }>(
		databaseUrl,
		"SELECT name, cron FROM queue.schedule WHERE name NOT LIKE 'queue.%' ORDER BY name",
	);

const scheduleEnv = (schedule?: string): Record<string, string> =>
	schedule === undefined ? {} : { SCHEDULE_FOO_STALE_ARCHIVE: schedule };

// Runs src/migrate.ts the way a deploy does, here against a database that is already migrated.
const migrateRun = (databaseUrl: string, schedule?: string) =>
	execFileAsync("node", ["--import", "varlock/auto-load", "src/migrate.ts"], {
		env: childEnvCreate({
			APP_ENV: "test",
			DATABASE_URL: databaseUrl,
			...scheduleEnv(schedule),
		}),
	});

// The step migrate runs for Schedules, in-process: the cron logic without a child boot per case.
const syncRun = (databaseUrl: string, schedule?: string) =>
	queueSchedulesSync({
		databaseUrl,
		env: scheduleEnv(schedule),
		schedules: fooSchedules,
	});

describe("schedules", () => {
	it("migrate syncs foo.stale-archive with its own cron", async () => {
		await using database = await integrationDatabaseCreate();
		await query(database.databaseUrl, "DELETE FROM queue.schedule");

		await migrateRun(database.databaseUrl);

		expect(await scheduled(database.databaseUrl)).toEqual([
			{ cron: "0 3 * * *", name: "foo.stale-archive" },
		]);
	});

	it("migrate takes the cron from SCHEDULE_FOO_STALE_ARCHIVE", async () => {
		await using database = await integrationDatabaseCreate();

		await syncRun(database.databaseUrl, "*/5 * * * *");

		expect(await scheduled(database.databaseUrl)).toEqual([
			{ cron: "*/5 * * * *", name: "foo.stale-archive" },
		]);
	});

	it("migrate removes foo.stale-archive when SCHEDULE_FOO_STALE_ARCHIVE=off", async () => {
		await using database = await integrationDatabaseCreate();
		expect(await scheduled(database.databaseUrl)).toHaveLength(1);

		await syncRun(database.databaseUrl, "off");

		expect(await scheduled(database.databaseUrl)).toEqual([]);
	});

	it("migrate fails naming SCHEDULE_FOO_STALE_ARCHIVE when its cron is bad, and changes nothing", async () => {
		await using database = await integrationDatabaseCreate();

		await expect(syncRun(database.databaseUrl, "every day")).rejects.toThrow(
			"queueSchedulesSync: env.SCHEDULE_FOO_STALE_ARCHIVE: invalid cron",
		);
		expect(await scheduled(database.databaseUrl)).toEqual([
			{ cron: "0 3 * * *", name: "foo.stale-archive" },
		]);
	});

	it(
		"a Worker boot changes no Schedule, whatever its own env says",
		async () => {
			await using database = await integrationDatabaseCreate();

			// A Worker of another version mid-rollout: here, one that has the Schedule turned off.
			await using _worker = await productionServerWorkerStart({
				databaseUrl: database.databaseUrl,
				env: scheduleEnv("off"),
			});

			expect(await scheduled(database.databaseUrl)).toEqual([
				{ cron: "0 3 * * *", name: "foo.stale-archive" },
			]);
			// The Worker boots as a child, so the test gets the boot budget, as in server-ready.test.ts (#774).
		},
		productionServerBootMs,
	);

	it(
		"a Worker warns about a Schedule migrate has not synced, and still boots",
		async () => {
			await using database = await integrationDatabaseCreate();
			await query(database.databaseUrl, "DELETE FROM queue.schedule");

			await using worker = await productionServerWorkerStart({
				databaseUrl: database.databaseUrl,
				env: { LOG_LEVEL: "warn" },
			});

			expect(worker.stdout()).toContain(
				"Schedule is not in the database; it will not run until migrate runs",
			);
			expect(worker.stdout()).toContain("foo.stale-archive");
			expect(await scheduled(database.databaseUrl)).toEqual([]);
			// The Worker boots as a child, so the test gets the boot budget, as in server-ready.test.ts (#774).
		},
		productionServerBootMs,
	);
});
