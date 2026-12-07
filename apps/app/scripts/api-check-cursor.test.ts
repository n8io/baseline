import { describe, expect, it } from "vitest";
import { cursorSchemaLengthMax } from "../src/cursor-schema.ts";
import { apiCheckCursorCapped } from "./api-check-cursor.ts";

describe("apiCheckCursorCapped", () => {
	const body = (cursor: Record<string, unknown>) => ({
		paths: {
			"/foos": {
				query: {
					requestBody: {
						content: {
							"application/json": {
								schema: {
									properties: { cursor, limit: { type: "integer" } },
									type: "object",
								},
							},
						},
					},
				},
			},
		},
	});

	it("caps a request's uncapped cursor string at cursorSchemaLengthMax", () => {
		expect(apiCheckCursorCapped(body({ type: "string" }))).toStrictEqual(
			body({ maxLength: cursorSchemaLengthMax, type: "string" }),
		);
	});

	it("caps a cursor in a component schema too", () => {
		const components = (cursor: Record<string, unknown>) => ({
			components: { schemas: { FooList: { properties: { cursor } } } },
		});

		expect(apiCheckCursorCapped(components({ type: "string" }))).toStrictEqual(
			components({ maxLength: cursorSchemaLengthMax, type: "string" }),
		);
	});

	it("leaves a capped cursor, a non-string cursor and other properties alone", () => {
		const capped = body({ maxLength: 10, type: "string" });
		const number = body({ type: "integer" });

		expect(apiCheckCursorCapped(capped)).toStrictEqual(capped);
		expect(apiCheckCursorCapped(number)).toStrictEqual(number);
		expect(apiCheckCursorCapped({})).toStrictEqual({});
		expect(apiCheckCursorCapped({ tags: ["a", { name: "b" }] })).toStrictEqual({
			tags: ["a", { name: "b" }],
		});
	});
});
