import { describe, expect, it } from "vitest";
import { modelFieldsParse } from "./model-create-fields-parse.ts";

describe("modelFieldsParse", () => {
	it("reads each field's name and type, in order", () => {
		expect(
			modelFieldsParse([
				"dueOn:date",
				"status:text",
				"score:number",
				"present:boolean",
			]),
		).toEqual({
			fields: [
				{ kind: "date", name: "dueOn" },
				{ kind: "text", name: "status" },
				{ kind: "number", name: "score" },
				{ kind: "boolean", name: "present" },
			],
		});
		expect(modelFieldsParse([])).toEqual({ fields: [] });
	});

	it.each([
		["status", "is not a field"],
		["status:string", "the type is text, number, date, boolean"],
		["status:text:unique", "is not a field"],
		["due-on:date", "write it in camelCase"],
		["Status:text", "write it in camelCase"],
		["createdAt:date", "is taken"],
		["intent:text", "is taken"],
		["fooCount:number", "names foo"],
	])("refuses %s", (text, reason) => {
		expect(modelFieldsParse(["present:boolean", text])).toEqual({
			refusal: expect.stringContaining(reason),
		});
	});

	it("refuses a field named twice", () => {
		expect(modelFieldsParse(["day:date", "day:text"])).toEqual({
			refusal: '"day" is named twice',
		});
	});
});
