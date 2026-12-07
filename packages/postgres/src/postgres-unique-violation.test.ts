import { describe, expect, it } from "vitest";
import { postgresUniqueViolationRead } from "./index.ts";

const violation = { code: "23505", constraint: "foo_name_key" };

describe("postgresUniqueViolationRead", () => {
	it("reads the constraint, columns and values from the detail", () => {
		expect(
			postgresUniqueViolationRead(
				new Error("outer", {
					cause: {
						...violation,
						detail: "Key (league_id, name)=(7, Eagles) already exists.",
					},
				}),
			),
		).toEqual({
			columns: ["league_id", "name"],
			constraint: "foo_name_key",
			values: ["7", "Eagles"],
		});
	});

	it("leaves columns and values empty when the detail is missing or cannot be split", () => {
		const empty = { columns: [], constraint: "foo_name_key", values: [] };
		expect(postgresUniqueViolationRead(violation)).toEqual(empty);
		expect(
			postgresUniqueViolationRead({
				...violation,
				detail: "Key (league_id, name)=(7, Eagles, Inc) already exists.",
			}),
		).toEqual(empty);
		expect(
			postgresUniqueViolationRead({
				...violation,
				detail: "Key (name)=(Eagles, Inc) already exists.",
			}),
		).toEqual({ ...empty, columns: ["name"], values: ["Eagles, Inc"] });
	});

	it("reads only a detail that is a string, whole", () => {
		const empty = { columns: [], constraint: "foo_name_key", values: [] };
		const read = (detail: unknown) =>
			postgresUniqueViolationRead({ ...violation, detail });

		expect(
			read({ toString: () => "Key (name)=(Eagles) already exists." }),
		).toEqual(empty);
		expect(read("The Key (name)=(Eagles) already exists.")).toEqual(empty);
		expect(read("Key (name)=(Eagles) already exists. See log.")).toEqual(empty);
		expect(read("Key (name)=(Eagles) already exists.")).toEqual({
			columns: ["name"],
			constraint: "foo_name_key",
			values: ["Eagles"],
		});
	});

	it("answers undefined for anything that is not a unique violation", () => {
		expect(postgresUniqueViolationRead(new Error("other"))).toBeUndefined();
		expect(
			postgresUniqueViolationRead({ code: "23503", constraint: "x" }),
		).toBeUndefined();
		expect(postgresUniqueViolationRead(undefined)).toBeUndefined();
		expect(
			postgresUniqueViolationRead({ code: "23505", constraint: 5 }),
		).toBeUndefined();
	});
});
