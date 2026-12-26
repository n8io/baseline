import { describe, expect, it } from "vitest";
import {
	integrationDatabaseNameCreate,
	integrationDatabaseNameRunIdCreate,
} from "./integration-database-name.ts";
import { telemetryNameProblem } from "./telemetry-name-problem.ts";

describe("integrationDatabaseNameCreate", () => {
	it("makes a name a span can carry: it never reads as an id or a number", () => {
		const runId = integrationDatabaseNameRunIdCreate();
		const names = Array.from({ length: 500 }, () =>
			integrationDatabaseNameCreate(runId),
		);

		expect(names.map((name) => telemetryNameProblem(`SELECT ${name}`))).toEqual(
			names.map(() => undefined),
		);
		expect(new Set(names).size).toBe(names.length);
		expect(names.every((name) => name.startsWith(`test_${runId}_`))).toBe(true);
	});
});
