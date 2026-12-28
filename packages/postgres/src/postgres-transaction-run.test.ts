import { EventEmitter } from "node:events";
import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import {
	type PostgresClient,
	type PostgresTransactionRunConnection,
	type PostgresTransactionRunPool,
	postgresTransactionRun,
} from "./index.ts";
import { postgresLoggerDefault } from "./postgres-logger-default.ts";

// A pool whose one client records its queries, for the paths a live server can't force.
const fakePoolCreate = (
	failing: string[] = [],
	commitCommand = "COMMIT",
): {
	pgClient: PostgresTransactionRunConnection & EventEmitter;
	pgPool: PostgresTransactionRunPool;
	queries: string[];
	releases: unknown[];
	values: (readonly unknown[])[];
} => {
	const queries: string[] = [];
	const releases: unknown[] = [];
	const values: (readonly unknown[])[] = [];
	const pgClient = Object.assign(new EventEmitter(), {
		query: async (text: string, params?: readonly unknown[]) => {
			queries.push(text);
			if (params) values.push(params);
			if (failing.includes(text)) {
				throw new Error(`${text} failed`);
			}
			const command = text === "COMMIT" ? commitCommand : text;
			return { command, rowCount: 0, rows: [] };
		},
		release: (discard?: unknown) => {
			releases.push(discard);
		},
	});
	const pgPool: PostgresTransactionRunPool = { connect: async () => pgClient };
	return { pgClient, pgPool, queries, releases, values };
};

describe("postgresTransactionRun client handling", () => {
	it("returns a healthy client to the pool", async () => {
		const { pgPool, queries, releases, values } = fakePoolCreate();

		await postgresTransactionRun({ pgPool, work: async () => ok(undefined) });

		// The timeout travels as a bound value, so no statement text holds a literal.
		expect(queries).toEqual([
			"BEGIN",
			"SELECT set_config($1, $2, true)",
			"COMMIT",
		]);
		expect(values).toEqual([["transaction_timeout", "5000ms"]]);
		expect(releases).toEqual([undefined]);
	});

	it("rolls back an err Result and returns it", async () => {
		const { pgPool, queries } = fakePoolCreate();

		const result = await postgresTransactionRun({
			pgPool,
			work: async () => err("nope"),
		});

		expect(result).toEqual(err("nope"));
		expect(queries.at(-1)).toBe("ROLLBACK");
		expect(queries).not.toContain("COMMIT");
	});

	it("throws when COMMIT reports ROLLBACK, and returns the client to the pool", async () => {
		const { pgPool, releases } = fakePoolCreate([], "ROLLBACK");

		await expect(
			postgresTransactionRun({ pgPool, work: async () => ok(undefined) }),
		).rejects.toThrow(
			new Error(
				"postgresTransactionRun: Postgres rolled the transaction back at COMMIT; a query in work failed and its error was caught",
			),
		);
		expect(releases).toEqual([undefined]);
	});

	it("runs the callback's queries on the client, and refuses any use after the transaction", async () => {
		const { pgPool, queries } = fakePoolCreate();
		let leaked: PostgresClient | undefined;

		await postgresTransactionRun({
			pgPool,
			work: async (pgClient) => {
				leaked = pgClient;
				await pgClient.query("SELECT 1");
				return ok(undefined);
			},
		});

		expect(queries).toContain("SELECT 1");
		expect(() => leaked?.query("SELECT 2")).toThrow(
			"Postgres client used after its transaction ended",
		);
		expect(() => Reflect.get(leaked ?? {}, "processID")).toThrow(
			"Postgres client used after its transaction ended",
		);
	});

	it("hands the callback the client's own properties", async () => {
		const { pgClient, pgPool } = fakePoolCreate();
		Object.assign(pgClient, { processID: 42 });
		let seen: unknown;

		await postgresTransactionRun({
			pgPool,
			work: async (guarded) => {
				seen = Reflect.get(guarded, "processID");
				return ok(undefined);
			},
		});

		expect(seen).toBe(42);
	});

	it("discards a client whose ROLLBACK fails", async () => {
		const { pgPool, releases } = fakePoolCreate(["ROLLBACK"]);

		await expect(
			postgresTransactionRun({
				pgPool,
				work: async () => {
					throw new Error("boom");
				},
			}),
		).rejects.toThrow("boom");
		expect(releases).toEqual([true]);
	});

	it("discards and logs a client that emitted an error", async () => {
		using loggerError = loggerTestRecord({
			logger: postgresLoggerDefault(),
			method: "error",
		});
		const { pgClient, pgPool, releases } = fakePoolCreate();
		const error = new Error("connection reset");

		await postgresTransactionRun({
			pgPool,
			work: async () => {
				pgClient.emit("error", error);
				return ok(undefined);
			},
		});

		expect(loggerError.calls).toEqual([
			[
				{ err: error },
				"Postgres transaction client error; the connection is discarded, not returned to the pool",
			],
		]);
		expect(releases).toEqual([true]);
		expect(pgClient.listenerCount("error")).toBe(0);
	});

	it("closes the client as soon as the callback returns, before COMMIT", async () => {
		const { pgPool, queries } = fakePoolCreate();
		let leaked: PostgresClient | undefined;
		let lateError: unknown;

		await postgresTransactionRun({
			pgPool,
			work: async (pgClient) => {
				leaked = pgClient;
				// Read once the callback has returned and before COMMIT is sent.
				return {
					get ok(): true {
						try {
							void leaked?.query("SELECT 'late'");
						} catch (error) {
							lateError = error;
						}
						return true;
					},
					value: undefined,
				};
			},
		});

		expect(lateError).toEqual(
			new Error(
				"Postgres client used after its transaction ended; keep every query inside the callback",
			),
		);
		expect(queries).not.toContain("SELECT 'late'");
	});

	it("refuses a timeoutMs that is not a positive integer", async () => {
		await expect(
			postgresTransactionRun({
				pgPool: fakePoolCreate().pgPool,
				work: async () => ok(undefined),
				timeoutMs: 0,
			}),
		).rejects.toThrow(
			new TypeError(
				"postgresTransactionRun: timeoutMs must be a whole number from 1 to 2147483647, found 0",
			),
		);
		await expect(
			postgresTransactionRun({
				pgPool: fakePoolCreate().pgPool,
				work: async () => ok(undefined),
				timeoutMs: 2_147_483_648,
			}),
		).rejects.toThrow(
			new TypeError(
				"postgresTransactionRun: timeoutMs must be a whole number from 1 to 2147483647, found 2147483648",
			),
		);
		await expect(
			postgresTransactionRun({
				pgPool: fakePoolCreate().pgPool,
				work: async () => ok(undefined),
				timeoutMs: 1.5,
			}),
		).rejects.toThrow(TypeError);
	});
});
