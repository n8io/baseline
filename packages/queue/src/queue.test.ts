import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import { queueCreate } from "./index.ts";
import { queueLoggerDefault } from "./queue-logger-default.ts";
import type { QueueSql } from "./queue-sql.ts";

// The checks run before the queue touches its pool, so no Postgres is needed.
const pgPool: QueueSql = {
	query: () => Promise.reject(new Error("the pool is not used")),
};

describe("queueCreate", () => {
	it.each([
		["schema", "queueCreate sets it itself"],
		["supervise", "queueCreate sets it itself"],
		["connectionString", "the queue runs on pgPool; set it on the pool"],
		["ssl", "the queue runs on pgPool; set it on the pool"],
		["createSchema", "it only acts in queueMigrate"],
		["useListenNotify", "queueCreate sets it itself"],
		["notifyHeartbeatIntervalMs", "the queue does not support it"],
	])("refuses vendor.%s: %s", async (key, reason) => {
		await expect(
			queueCreate({ pgPool, role: "publisher", vendor: { [key]: undefined } }),
		).rejects.toThrow(
			new TypeError(`queueCreate: vendor.${key} is not allowed: ${reason}`),
		);
	});

	it.each(["Worker", "", undefined, null])("refuses role %j", async (role) => {
		await expect(
			Reflect.apply(queueCreate, undefined, [{ pgPool, role }]),
		).rejects.toThrow(
			new TypeError(
				`queueCreate: role must be "publisher" or "worker", found ${JSON.stringify(role)}`,
			),
		);
	});

	it.each([0, -1, 1.5])("refuses concurrency %s", async (concurrency) => {
		await expect(
			queueCreate({ concurrency, pgPool, role: "worker" }),
		).rejects.toThrow(
			new TypeError(
				`queueCreate: concurrency must be a whole number, 1 or more, found ${concurrency}`,
			),
		);
	});
});

describe("queueCreate before queueMigrate has run", () => {
	// pg-boss asks for the version table first: no name means it is not installed.
	const poolWithoutSchema: QueueSql = {
		query: () => Promise.resolve({ rowCount: 1, rows: [{ name: null }] }),
	};

	it("rejects with a code the logger keeps, since it never logs a message", async () => {
		await expect(
			queueCreate({ pgPool: poolWithoutSchema, role: "publisher" }),
		).rejects.toMatchObject({ code: "QUEUE_MIGRATE_NEEDED" });
	});

	it("logs, in a message the logger keeps, that pnpm migrate must run first", async () => {
		using logged = loggerTestRecord({
			logger: queueLoggerDefault(),
			method: "error",
		});

		await queueCreate({
			pgPool: poolWithoutSchema,
			role: "publisher",
		}).catch(() => undefined);

		expect(logged.calls).toHaveLength(1);
		expect(logged.calls[0]?.[1]).toContain("pnpm migrate");
	});
});
