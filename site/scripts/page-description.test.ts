import { describe, expect, it } from "vitest";
import { pageDescriptionFind } from "./page-description.ts";

describe("pageDescriptionFind", () => {
	it("reads the first prose paragraph as plain text", () => {
		expect(
			pageDescriptionFind(
				'<p><img src="x.svg"></p>\n\n**Bold promise.** Use [`ok`](./ok.md) and <code>err</code>.\nSecond line.\n\n```sh\npnpm add x\n```',
			),
		).toBe("Bold promise. Use ok and err. Second line.");
	});

	it("skips an ADR's status line", () => {
		expect(
			pageDescriptionFind("Status: accepted, 2026-11-18\n\nThe reason."),
		).toBe("The reason.");
	});

	it("cuts a long paragraph at a word within the limit", () => {
		const description = pageDescriptionFind("one two three four five", 12);
		expect(description).toBe("one two…");
		expect(description.length).toBeLessThanOrEqual(12);
	});

	it("throws when there is no prose", () => {
		expect(() => pageDescriptionFind("## Only a heading\n\n| a |")).toThrow(
			"no prose paragraph",
		);
	});
});
