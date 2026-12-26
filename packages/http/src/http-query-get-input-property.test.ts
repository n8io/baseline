import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { httpQueryGetInputCreate } from "./http-query-get-input.ts";

const FooListBody = z.strictObject({
	archived: z.boolean().optional(),
	ids: z.array(z.number().int()).optional(),
	limit: z.number().int().optional(),
	name: z.string().optional(),
	tag: z.array(z.string()).optional(),
});

const read = httpQueryGetInputCreate(FooListBody);

// Any input the schema takes, as a client would hold it before sending.
const inputArbitrary = fc.record(
	{
		archived: fc.boolean(),
		ids: fc.array(fc.maxSafeInteger(), { minLength: 1 }),
		limit: fc.maxSafeInteger(),
		name: fc.string(),
		tag: fc.array(fc.string(), { minLength: 1 }),
	},
	{ requiredKeys: [] },
);

// The query string a client writes for that input (`URLSearchParams`, a list repeating its key),
// read back the way Hono hands it over: a key sent once as text, a repeated key as a list.
const queryRead = (input: Record<string, unknown>) => {
	const params = new URLSearchParams();
	for (const [name, value] of Object.entries(input)) {
		for (const item of [value].flat()) params.append(name, String(item));
	}
	const search = new URLSearchParams(params.toString());
	return Object.fromEntries(
		[...new Set(search.keys())].map((name) => {
			const values = search.getAll(name);
			return [name, values.length === 1 ? (values[0] ?? "") : values];
		}),
	);
};

describe("httpQueryGetInputCreate properties", () => {
	it("reads from a query string exactly the input a JSON body would carry", async () => {
		await fc.assert(
			fc.property(inputArbitrary, (input) => {
				// toEqual: fast-check builds records without a prototype.
				expect(read?.(queryRead(input))).toEqual(input);
			}),
		);
	});

	it("never throws, whatever keys and text a query string holds", async () => {
		await fc.assert(
			fc.property(
				fc.dictionary(
					fc.string(),
					fc.oneof(fc.string(), fc.array(fc.string(), { minLength: 2 })),
				),
				(query) => {
					const input = read?.(query);

					expect(Object.keys(input ?? {})).toStrictEqual(Object.keys(query));
				},
			),
		);
	});
});
