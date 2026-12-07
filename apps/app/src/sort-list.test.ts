import { describe, expect, it } from "vitest";
import { z } from "zod";
import { sortListParse, sortListSchemaCreate } from "./sort-list.ts";

const fields = ["createdAt", "name", "updatedAt"] as const;
const schema = sortListSchemaCreate({ fallback: ["-createdAt"], fields });

describe("sortListSchemaCreate", () => {
	it("defaults when left out", () => {
		expect(schema.parse(undefined)).toEqual(["-createdAt"]);
	});

	it("keeps the order of the fields it is given, ascending and descending", () => {
		expect(schema.parse(["-updatedAt", "name"])).toEqual([
			"-updatedAt",
			"name",
		]);
		expect(schema.parse(["createdAt", "-name", "updatedAt"])).toEqual([
			"createdAt",
			"-name",
			"updatedAt",
		]);
	});

	it("gives each caller its own default", () => {
		const first = schema.parse(undefined);
		first.push("name");

		expect(schema.parse(undefined)).toEqual(["-createdAt"]);
	});

	it.each([
		["a field twice", ["name", "name"]],
		["a field in both directions", ["name", "-name"]],
		["a field in both directions, descending first", ["-name", "name"]],
		["no field", []],
		["more fields than there are", ["name", "-name", "createdAt", "updatedAt"]],
		["an unknown field", ["title"]],
		["an unknown field after a known one", ["name", "-title"]],
		["a double minus", ["--name"]],
		["a plus", ["+name"]],
		["another case", ["Name"]],
		["a space", ["name "]],
		["a bare minus", ["-"]],
		["an empty string", [""]],
		["SQL after a field", ["name; DROP TABLE foo"]],
		["a subquery", ["name DESC, (SELECT pg_sleep(5))"]],
		["a condition", ["1=1"]],
		["a comment", ["name--"]],
		["a number", [1]],
		["null", [null]],
		["an object", [{ field: "name" }]],
		["a nested list", [["name"]]],
		["a string instead of a list", "name"],
		["an object instead of a list", { 0: "name" }],
		["null instead of a list", null],
	])("refuses %s", (_name, value) => {
		expect(schema.safeParse(value).success).toBe(false);
	});

	it("takes one sort and as many as there are fields", () => {
		expect(schema.safeParse(["name"]).success).toBe(true);
		expect(schema.safeParse(["name", "-createdAt", "updatedAt"]).success).toBe(
			true,
		);
	});

	it("makes an OpenAPI array of enum strings, with its bounds and default", () => {
		const { properties } = z.toJSONSchema(z.object({ sort: schema }), {
			io: "input",
		}) as unknown as { properties: { sort: unknown } };

		expect(properties.sort).toMatchObject({
			default: ["-createdAt"],
			items: {
				enum: [
					"createdAt",
					"-createdAt",
					"name",
					"-name",
					"updatedAt",
					"-updatedAt",
				],
				type: "string",
			},
			maxItems: 3,
			minItems: 1,
			type: "array",
		});
	});
});

describe("sortListParse", () => {
	it("splits a field and its direction", () => {
		expect(sortListParse("name", fields)).toEqual({
			descending: false,
			field: "name",
		});
		expect(sortListParse("-updatedAt", fields)).toEqual({
			descending: true,
			field: "updatedAt",
		});
	});

	it("gives the field from the list, and throws a TypeError for one that is not in it", () => {
		expect(sortListParse("-name", fields).field).toBe(fields[1]);
		expect(() => sortListParse("-title", fields)).toThrow(
			new TypeError(
				"sortListParse: title is none of createdAt, name, updatedAt",
			),
		);
	});
});
