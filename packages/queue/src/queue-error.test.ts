import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { PgBoss } from "pg-boss";
import { describe, expect, it } from "vitest";
import { queueErrorHandleCreate } from "./queue-error.ts";
import { queueLoggerDefault } from "./queue-logger-default.ts";

const queue = "search.foo-created";
const refused = { code: "ECONNREFUSED", message: "connect", queue };

// Hands `error` over at each of `seconds`, as pg-boss does, and returns what was logged when.
const loggedAt = (reports: { error: unknown; seconds: number }[]) => {
	using error = loggerTestRecord({
		logger: queueLoggerDefault(),
		method: "error",
	});
	using warn = loggerTestRecord({
		logger: queueLoggerDefault(),
		method: "warn",
	});
	let at = 1_000_000;
	const startedAt = at;
	const handle = queueErrorHandleCreate({
		boss: new PgBoss({
			db: { executeSql: () => Promise.reject(new Error("not used")) },
		}),
		now: () => at,
	});
	const errors: number[] = [];
	const warnings: number[] = [];
	for (const report of reports) {
		at = startedAt + report.seconds * 1000;
		const before = { errors: error.calls.length, warnings: warn.calls.length };
		handle(report.error);
		if (error.calls.length > before.errors) errors.push(report.seconds);
		if (warn.calls.length > before.warnings) warnings.push(report.seconds);
	}
	return { errorCalls: [...error.calls], errors, warnings };
};

// A lost connection every 10 s for `seconds`, starting at `from`.
const lostFor = (seconds: number, from = 0) =>
	Array.from({ length: seconds / 10 + 1 }, (_, index) => ({
		error: refused,
		seconds: from + index * 10,
	}));

describe("queueErrorHandleCreate", () => {
	it.each([
		{ code: "57P01" },
		{ code: "57P03" },
		{ code: "EAI_AGAIN" },
		{ code: "ECONNREFUSED" },
		{ code: "ECONNRESET" },
		{ code: "ETIMEDOUT" },
		{ message: "Timeout exceeded when trying to connect (Queue: a)" },
		{ message: "Connection terminated unexpectedly" },
		{ message: "Connection terminated due to connection timeout" },
		{
			message: "terminating connection due to administrator command",
		},
	])("warns of a lost connection and logs no error: %j", (reported) => {
		expect(loggedAt([{ error: reported, seconds: 0 }])).toMatchObject({
			errors: [],
			warnings: [0],
		});
	});

	it("warns once per 30 s of a short blip and logs no error", () => {
		expect(loggedAt(lostFor(120))).toMatchObject({
			errors: [],
			warnings: [0, 30, 60, 90, 120],
		});
	});

	it("logs one error once Postgres has been gone for over 2 minutes", () => {
		const { errorCalls, errors } = loggedAt(lostFor(600));

		expect(errors).toEqual([130]);
		expect(errorCalls).toEqual([
			[
				{ err: expect.any(Error), unreachableSeconds: 130 },
				"Postgres has been unreachable for over 2 minutes; the queue keeps polling",
			],
		]);
	});

	it("counts the lost connections of every queue as one outage", () => {
		const reports = lostFor(300).map(({ seconds }, index) => ({
			error: { ...refused, queue: `queue-${index % 2}` },
			seconds,
		}));

		expect(loggedAt(reports).errors).toEqual([130]);
	});

	it("starts the 2 minutes over after a minute without a lost connection", () => {
		expect(loggedAt([...lostFor(100), ...lostFor(130, 160)]).errors).toEqual([
			290,
		]);
	});

	it("logs a second outage as its own error", () => {
		expect(loggedAt([...lostFor(140), ...lostFor(130, 200)]).errors).toEqual([
			130, 330,
		]);
	});

	it("logs any other failure as an error at once, then once per 30 s, also in a blip", () => {
		const other = { code: "42P01", message: "no such table", queue };
		const logged = loggedAt([
			{ error: refused, seconds: 0 },
			{ error: other, seconds: 1 },
			{ error: other, seconds: 20 },
			{ error: other, seconds: 31 },
		]);

		expect(logged).toMatchObject({ errors: [1, 31], warnings: [0] });
	});

	it("logs a failure that says nothing as an error", () => {
		expect(loggedAt([{ error: undefined, seconds: 0 }]).errors).toEqual([0]);
	});
});
