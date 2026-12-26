import { describe, expect, it } from "vitest";
import { telemetryHygieneProblems } from "./telemetry-hygiene-problems.ts";

const literal =
	"db.query.text holds a literal value; a statement carries $1 placeholders only";

const problemsOf = (text: string): string[] =>
	telemetryHygieneProblems({
		metrics: [],
		spans: [
			{
				attributes: [{ key: "db.query.text", value: { stringValue: text } }],
				kind: 3,
				name: "pg.query:INSERT baseline",
				parentSpanId: "",
				spanId: "0000000000000001",
				traceId: "00000000000000000000000000000001",
			},
		],
		texts: {},
	}).filter((problem) => problem.startsWith("db.query.text"));

describe("the text of a database statement", () => {
	it.each([
		["a string", `update "billing"."invoice" set "email" = 'a@example.com'`],
		["a long number", `select * from "billing"."invoice" where "card" = 41111`],
		["a setting", "SET LOCAL transaction_timeout = '5000ms'"],
	])("holds no literal: %s", (_name, text) => {
		expect(problemsOf(text)).toEqual([literal]);
	});

	it("may hold placeholders", () => {
		expect(
			problemsOf(`update "billing"."invoice" set "email" = $1 where "id" = $2`),
		).toEqual([]);
	});

	// pg-boss writes a queue's name and its own constants into its statements; a job's data is $1.
	it("may hold the queue's own constants", () => {
		expect(
			problemsOf(`
    INSERT INTO queue.job_common (id, name, data)
    SELECT COALESCE(id, gen_random_uuid()) as id, 'billing.order-placed.ordered' as name, data
    FROM json_to_recordset($1::text::json) as x (id uuid, data jsonb)
    LEFT JOIN queue.queue q ON q.name = 'billing.order-placed.ordered'`),
		).toEqual([]);
	});
});
