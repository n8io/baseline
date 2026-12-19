import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import { type PostgresPool, postgresPoolCreate } from "./index.ts";
import { postgresLoggerDefault } from "./postgres-logger-default.ts";
import { postgresTestDriverRead } from "./postgres-test-driver-read.ts";

// Option checks and defaults: no connection is made, so these run without Docker.
describe("postgresPoolCreate", () => {
	it.each([
		["mysql://user:secret@host/db", '"mysql://"'],
		["memory://", '"memory://"'],
		["user:secret@host/db", '"user://"'],
		["//host/db", "no scheme"],
	])("refuses %s, naming the valid schemes but never the URL", (url, found) => {
		expect(() => postgresPoolCreate({ databaseUrl: url })).toThrow(
			new TypeError(
				`postgresPoolCreate: databaseUrl must start with postgres:// or postgresql://, found ${found}`,
			),
		);
	});

	it("applies the defaults and lets overrides win", async () => {
		await using pgPool = postgresPoolCreate({
			databaseUrl: "postgresql://localhost/db",
		});
		await using pgPoolSmall = postgresPoolCreate({
			databaseUrl: "postgres://localhost/db",
			max: 2,
		});

		expect(postgresTestDriverRead(pgPool).options).toMatchObject({
			connectionString: "postgresql://localhost/db",
			connectionTimeoutMillis: 3_000,
			keepAlive: true,
			keepAliveInitialDelayMillis: 10_000,
			max: 10,
			idle_in_transaction_session_timeout: 30_000,
			query_timeout: 16_000,
			statement_timeout: 15_000,
		});
		expect(postgresTestDriverRead(pgPoolSmall).options.max).toBe(2);
	});

	it("passes vendor settings to pg, and its own options win", async () => {
		await using pgPool = postgresPoolCreate({
			databaseUrl: "postgres://localhost/db",
			max: 3,
			vendor: { idleTimeoutMillis: 1_000, keepAlive: false },
		});

		expect(postgresTestDriverRead(pgPool).options).toMatchObject({
			connectionString: "postgres://localhost/db",
			idleTimeoutMillis: 1_000,
			keepAlive: false,
			max: 3,
		});
	});

	it.each([
		["connectionString", "databaseUrl"],
		["connectionTimeoutMillis", "connectTimeoutMs"],
		["host", "databaseUrl"],
		["max", "max"],
		["password", "databaseUrl"],
		["query_timeout", "queryTimeoutMs"],
	])("refuses vendor.%s, which %s sets", (key, option) => {
		expect(() =>
			postgresPoolCreate({
				databaseUrl: "postgres://localhost/db",
				vendor: { [key]: 1 },
			}),
		).toThrow(
			new TypeError(
				`postgresPoolCreate: vendor.${key} is not allowed: set it with ${option} instead`,
			),
		);
	});

	it("refuses vendor.ssl when the URL sets TLS, since pg lets the URL win", () => {
		expect(() =>
			postgresPoolCreate({
				databaseUrl: "postgres://localhost/db?sslmode=require",
				vendor: { ssl: { rejectUnauthorized: true } },
			}),
		).toThrow(
			new TypeError(
				"postgresPoolCreate: vendor.ssl is not allowed with sslmode in databaseUrl: pg lets the URL win; set TLS in one place",
			),
		);
	});

	it.each(["connectTimeoutMs", "max", "queryTimeoutMs"] as const)(
		"refuses a %s that is not a positive integer",
		(option) => {
			for (const value of [0, -1, 1.5, Number.NaN]) {
				expect(() =>
					postgresPoolCreate({
						databaseUrl: "postgres://localhost/db",
						[option]: value,
					}),
				).toThrow(
					new TypeError(
						`postgresPoolCreate: ${option} must be a whole number${option === "max" ? ", 1 or more" : " from 1 to 2147483647"}, found ${value}`,
					),
				);
			}
		},
	);

	it.each(["connectTimeoutMs", "queryTimeoutMs"] as const)(
		"refuses a %s over 2147483647, the most a timer holds",
		(option) => {
			expect(() =>
				postgresPoolCreate({
					databaseUrl: "postgres://localhost/db",
					[option]: 2_147_483_648,
				}),
			).toThrow(
				new TypeError(
					`postgresPoolCreate: ${option} must be a whole number from 1 to 2147483647, found 2147483648`,
				),
			);
		},
	);

	it("reads null as the default, except queryTimeoutMs, where null turns the limit off", async () => {
		await using pgPool = postgresPoolCreate({
			connectTimeoutMs: null,
			databaseUrl: "postgres://localhost/db",
			max: null,
			queryTimeoutMs: null,
			vendor: null,
		});

		expect(postgresTestDriverRead(pgPool).options).toMatchObject({
			connectionTimeoutMillis: 3_000,
			keepAlive: true,
			max: 10,
		});
		expect(
			postgresTestDriverRead(pgPool).options.query_timeout,
		).toBeUndefined();
	});

	it("logs idle client errors instead of crashing the process", async () => {
		using loggerError = loggerTestRecord({
			logger: postgresLoggerDefault(),
			method: "error",
		});
		await using pgPool = postgresPoolCreate({
			databaseUrl: "postgres://localhost/db",
		});
		const error = new Error("connection reset");

		postgresTestDriverRead(pgPool).emit("error", error);

		expect(loggerError.calls).toEqual([
			[
				{ err: error },
				"Postgres idle client error; the pool drops that connection and opens a new one on demand",
			],
		]);
	});

	it("await using ends the pool when its block ends", async () => {
		let ended: PostgresPool;
		{
			await using pgPool = postgresPoolCreate({
				databaseUrl: "postgres://localhost/db",
			});
			ended = pgPool;
		}

		expect(postgresTestDriverRead(ended).ended).toBe(true);
	});
});
