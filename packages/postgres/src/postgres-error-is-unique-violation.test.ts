import { describe, expect, it } from "vitest";
import { postgresErrorIsUniqueViolation } from "./index.ts";

const violation = { code: "23505", constraint: "foo_name_key" };

describe("postgresErrorIsUniqueViolation", () => {
	it("matches a 23505 on the constraint, directly or in the cause chain", () => {
		expect(postgresErrorIsUniqueViolation(violation, "foo_name_key")).toBe(
			true,
		);
		expect(
			postgresErrorIsUniqueViolation(
				new Error("outer", { cause: new Error("mid", { cause: violation }) }),
				"foo_name_key",
			),
		).toBe(true);
	});

	it("rejects another constraint, another code or a non-error", () => {
		expect(postgresErrorIsUniqueViolation(violation, "foo_pkey")).toBe(false);
		expect(
			postgresErrorIsUniqueViolation(
				{ code: "23503", constraint: "foo_name_key" },
				"foo_name_key",
			),
		).toBe(false);
		expect(postgresErrorIsUniqueViolation(undefined, "foo_name_key")).toBe(
			false,
		);
		expect(postgresErrorIsUniqueViolation("23505", "foo_name_key")).toBe(false);
	});

	it("answers false for null and for a constraint that is not a string", () => {
		expect(postgresErrorIsUniqueViolation(null, "foo_name_key")).toBe(false);
		expect(
			postgresErrorIsUniqueViolation(
				{ code: "23505", constraint: 5 },
				"foo_name_key",
			),
		).toBe(false);
	});

	it("stops on a cause cycle", () => {
		const first: { cause?: unknown } = {};
		first.cause = { cause: first };

		expect(postgresErrorIsUniqueViolation(first, "foo_name_key")).toBe(false);
	});
});
