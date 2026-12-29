import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
	httpQueryGetInputCreate,
	httpQueryGetInputUnreadableName,
} from "./http-query-get-input.ts";

const FooListBody = z.strictObject({
	archived: z.boolean().default(false),
	cursor: z.string().optional(),
	ids: z.array(z.number()).default([]),
	limit: z.number().int().min(1).default(50),
	note: z.string().nullable().optional(),
	on: z.array(z.boolean()).optional(),
	ratio: z.number().optional(),
	size: z.union([z.number(), z.null()]).optional(),
	sort: z.enum(["name", "-name"]).default("name"),
	tag: z.array(z.string()).optional(),
});

const reader = httpQueryGetInputCreate(FooListBody);
const read = (query: Record<string, string | string[]>) => reader?.(query);

describe("httpQueryGetInputCreate", () => {
	it("reads each value as its field's type, so the schema takes what a JSON body would hold", () => {
		const input = read({
			archived: "true",
			cursor: "12",
			limit: "2",
			note: "true",
			ratio: "-0.5",
			size: "10",
			sort: "-name",
		});

		expect(input).toStrictEqual({
			archived: true,
			cursor: "12",
			limit: 2,
			note: "true",
			ratio: -0.5,
			size: 10,
			sort: "-name",
		});
		expect(FooListBody.parse(input)).toMatchObject({
			archived: true,
			limit: 2,
		});
	});

	it("reads a nullable enum as text, and text that says false as text", () => {
		const reader = httpQueryGetInputCreate(
			z.strictObject({
				note: z.string().optional(),
				status: z.enum(["open", "done"]).nullable().optional(),
			}),
		);

		expect(reader?.({ note: "false", status: "open" })).toStrictEqual({
			note: "false",
			status: "open",
		});
	});

	it("reads false, and leaves out what the query string leaves out", () => {
		expect(read({ archived: "false" })).toStrictEqual({ archived: false });
		expect(read({})).toStrictEqual({});
	});

	it("reads a list field sent once or repeated, each item as the list's type", () => {
		expect(read({ ids: "7", on: ["true", "false"], tag: "a" })).toStrictEqual({
			ids: [7],
			on: [true, false],
			tag: ["a"],
		});
		expect(read({ ids: ["7", "8"], tag: ["a", "b"] })).toStrictEqual({
			ids: [7, 8],
			tag: ["a", "b"],
		});
	});

	it("reads a nullable or optional list as a list of its element type", () => {
		const reader = httpQueryGetInputCreate(
			z.strictObject({
				both: z.array(z.string()).nullable().optional(),
				ids: z.array(z.number()).nullable(),
				on: z.array(z.boolean().nullable()).nullable().default(null),
				tag: z.array(z.string()).optional(),
			}),
		);

		expect(
			reader?.({ both: "a", ids: "7", on: "true", tag: ["a", "b"] }),
		).toStrictEqual({ both: ["a"], ids: [7], on: [true], tag: ["a", "b"] });
	});

	it("reads a union of text values, nested in another union, as text", () => {
		const reader = httpQueryGetInputCreate(
			z.strictObject({
				kind: z.union([z.union([z.literal("a"), z.literal("b")]), z.string()]),
			}),
		);

		expect(reader?.({ kind: "a" })).toStrictEqual({ kind: "a" });
	});

	it("reads a field whose schema has a metadata id", () => {
		const reader = httpQueryGetInputCreate(
			z.strictObject({ id: z.string().meta({ id: "FooQueryId" }) }),
		);

		expect(reader?.({ id: "a" })).toStrictEqual({ id: "a" });
	});

	it.each([
		["limit", "", "empty text"],
		["limit", "abc", "words"],
		["limit", "1e3", "an exponent"],
		["limit", " 1", "padded digits"],
		["limit", "01", "a leading zero"],
		["limit", "1.", "a bare point"],
		["limit", "0x10", "hex"],
		["limit", "1 2", "two numbers"],
		["archived", "yes", "yes"],
		["archived", "1", "one"],
		["archived", "TRUE", "capitals"],
		["archived", "", "empty text"],
	])("leaves %s=%j (%s) as text, which the schema refuses", (name, text) => {
		const input = read({ [name]: text });

		expect(input).toStrictEqual({ [name]: text });
		expect(FooListBody.safeParse(input).success).toBe(false);
	});

	it("reads zero, a negative and a fraction as numbers", () => {
		expect(read({ ratio: "0" })).toStrictEqual({ ratio: 0 });
		expect(read({ ratio: "-12" })).toStrictEqual({ ratio: -12 });
		expect(read({ ratio: "10.25" })).toStrictEqual({ ratio: 10.25 });
	});

	it("keeps a field that takes one value as a list when it is sent twice, which the schema refuses", () => {
		const input = read({ limit: ["1", "2"] });

		expect(input).toStrictEqual({ limit: [1, 2] });
		expect(FooListBody.safeParse(input).success).toBe(false);
	});

	it("passes a key the schema does not name through as it came", () => {
		const input = read({ extra: "1", more: ["a", "b"] });

		expect(input).toStrictEqual({ extra: "1", more: ["a", "b"] });
		expect(FooListBody.safeParse(input).success).toBe(false);
	});

	it.each([
		["an object", z.object({ filter: z.object({ status: z.string() }) })],
		["a list of objects", z.object({ filter: z.array(z.object({})) })],
		["a list of lists", z.object({ filter: z.array(z.array(z.string())) })],
		[
			"a nullable list of objects",
			z.object({ filter: z.array(z.object({})).nullable() }),
		],
		[
			"one list or another",
			z.object({
				filter: z.union([z.array(z.string()), z.array(z.number())]),
			}),
		],
		[
			"text or a number",
			z.object({ filter: z.union([z.string(), z.number()]) }),
		],
		["anything", z.object({ filter: z.unknown() })],
		["not an object but text", z.string()],
		["not an object but a list", z.array(z.string())],
	])("gives no reader for a schema with a field that is %s", (_, schema) => {
		expect(httpQueryGetInputCreate(schema)).toBeUndefined();
	});

	it("gives a reader for an object with no fields", () => {
		expect(
			httpQueryGetInputCreate(z.strictObject({}))?.({ a: "1" }),
		).toStrictEqual({
			a: "1",
		});
	});
});

describe("httpQueryGetInputUnreadableName", () => {
	it.each([
		["a date", z.date()],
		[
			"a discriminated union",
			z.discriminatedUnion("kind", [z.object({ kind: z.literal("a") })]),
		],
	])("names a field that is text or %s", (_, other) => {
		const schema = z.strictObject({ filter: z.union([z.string(), other]) });

		expect(httpQueryGetInputUnreadableName(schema)).toBe("filter");
	});
});
