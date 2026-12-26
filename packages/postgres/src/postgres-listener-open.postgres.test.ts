import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import { type PostgresPool, postgresPoolCreate } from "./index.ts";
import { postgresLoggerDefault } from "./postgres-logger-default.ts";
import { postgresTestPgbouncerStart } from "./postgres-test-pgbouncer.ts";

let databaseUrl: string;
let pgPool: PostgresPool;

beforeAll(async () => {
	databaseUrl = await postgresTestDatabaseCreate();
	pgPool = postgresPoolCreate({ databaseUrl, max: 1 });
});

afterAll(() => pgPool.end());

const notify = (payload: string) =>
	pgPool.query("SELECT pg_notify('foo', $1)", [payload]);

// The listeners' own connections: the pool's one connection runs this query.
const listenerPids = async (): Promise<number[]> => {
	const { rows } = await pgPool.query<{ pid: number }>(
		"SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid()",
	);
	return rows.map((row) => row.pid);
};

const recorder = () => {
	const heard: string[] = [];
	return {
		heard,
		onListen: () => {
			heard.push("(listening)");
		},
		onMessage: (payload: string) => {
			heard.push(payload);
		},
	};
};

describe("PostgresPool.listen", () => {
	it("hears a NOTIFY on its channel beside a pool of one, until it is closed", async () => {
		const handlers = recorder();
		const listener = await pgPool.listen("foo", handlers);

		await notify("one");
		await pgPool.query("SELECT pg_notify('bar', 'other')");
		await notify("two");
		await expect
			.poll(() => handlers.heard)
			.toEqual(["(listening)", "one", "two"]);

		await listener.close();
		await expect.poll(listenerPids).toEqual([]);
	});

	it("reconnects after its connection is dropped, and says so", async () => {
		using warnings = loggerTestRecord({
			logger: postgresLoggerDefault(),
			method: "warn",
		});
		const handlers = recorder();
		const listener = await pgPool.listen("foo", handlers);
		const [pid] = await listenerPids();

		await pgPool.query("SELECT pg_terminate_backend($1)", [pid]);
		await expect
			.poll(() => handlers.heard, { timeout: 4_000 })
			.toEqual(["(listening)", "(listening)"]);
		await notify("after");
		await expect
			.poll(() => handlers.heard)
			.toEqual(["(listening)", "(listening)", "after"]);

		expect(warnings.calls).toHaveLength(1);
		await listener.close();
	});

	it("rejects behind PgBouncer in transaction mode, which would deliver nothing, and keeps no connection", async () => {
		const handlers = recorder();
		await using pooled = postgresPoolCreate({
			databaseUrl: await postgresTestPgbouncerStart(databaseUrl, "transaction"),
		});

		await expect(pooled.listen("foo", handlers)).rejects.toThrow(
			"Postgres delivers no NOTIFY to this connection",
		);
		expect(handlers.heard).toEqual([]);
	}, 120_000);

	it("hears a NOTIFY through PgBouncer in session mode", async () => {
		const handlers = recorder();
		await using pooled = postgresPoolCreate({
			databaseUrl: await postgresTestPgbouncerStart(databaseUrl, "session"),
		});
		const listener = await pooled.listen("foo", handlers);

		await notify("one");
		await expect.poll(() => handlers.heard).toEqual(["(listening)", "one"]);
		await listener.close();
	}, 120_000);

	it("destroy closes a listener left open", async () => {
		const own = postgresPoolCreate({ databaseUrl });
		await own.listen("foo", recorder());

		await own.destroy();

		await expect.poll(listenerPids).toEqual([]);
	});
});
