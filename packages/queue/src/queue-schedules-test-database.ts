import { ok } from "@n8io/baseline-result";
import pg from "pg";
import { afterAll, beforeEach } from "vitest";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	type Queue,
	queueCreate,
	queueMigrate,
	queueScheduleCreate,
} from "./index.ts";
import { queueBossGet } from "./queue.ts";

/** What `queueSchedulesTestDatabase` gives a test file. */
export type QueueSchedulesTestDatabase = {
	/** The Boss of a Queue; the tests are the caller. */
	bossGet: (queue: Queue) => ReturnType<typeof queueBossGet>;
	/** The URL of the database this test runs in. */
	readonly databaseUrl: string;
	/** The Schedules the database holds, by name, as the cron of each. */
	held: () => Promise<Record<string, string>>;
	/** A pool on the database this test runs in. */
	readonly pgPool: pg.Pool;
	/** A Schedule that does nothing. */
	schedule: (
		name: string,
		cron?: string,
	) => ReturnType<typeof queueScheduleCreate>;
	/** A worker Queue on the database; closed after the test. */
	worker: () => Promise<Queue>;
};

/**
 * Registers the hooks that give each test a fresh migrated database and closes the Queues it
 * made, and returns what the Schedule tests share. Call it once at the top of a test file.
 */
export const queueSchedulesTestDatabase = (): QueueSchedulesTestDatabase => {
	let databaseUrl: string;
	let pgPool: pg.Pool;
	const queues: Queue[] = [];

	const queuesClose = async (): Promise<void> => {
		for (const queue of queues.splice(0)) {
			await queue.close();
		}
	};

	beforeEach(async () => {
		await queuesClose();
		await pgPool?.end();
		databaseUrl = await postgresTestDatabaseCreate();
		await queueMigrate({ databaseUrl });
		pgPool = new pg.Pool({ connectionString: databaseUrl });
	});

	afterAll(async () => {
		await queuesClose();
		await pgPool.end();
	});

	return {
		bossGet: (queue) => queueBossGet(queue, "test"),
		get databaseUrl() {
			return databaseUrl;
		},
		held: async () => {
			const { rows } = await pgPool.query<{ name: string; cron: string }>(
				"SELECT name, cron FROM queue.schedule",
			);
			return Object.fromEntries(rows.map((row) => [row.name, row.cron]));
		},
		get pgPool() {
			return pgPool;
		},
		schedule: (name, cron = "0 3 * * *") =>
			queueScheduleCreate({ name, cron, run: async () => ok(undefined) }),
		worker: async () => {
			const queue = await queueCreate({ pgPool, role: "worker" });
			queues.push(queue);
			return queue;
		},
	};
};
