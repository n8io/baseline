import { describe, expect, it } from "vitest";
import { type ModelEdit, modelEditsApply } from "./model-create-edits.ts";

const edited = (text: string, edit: ModelEdit): string =>
	modelEditsApply({ path: "a.ts", text }, { edits: [edit], option: "--x" })
		.text;

describe("modelEditsApply", () => {
	it("replaces the first match, or every one, and takes the new text as it is written", () => {
		expect(edited("a a", { from: "a", to: "$&b" })).toBe("$&b a");
		expect(edited("a a", { all: true, from: "a", to: "$&b" })).toBe("$&b $&b");
	});

	it("drops the lines a pattern matches", () => {
		expect(edited("one\ntwo\none", { lines: /^one$/ })).toBe("two");
	});

	it("drops a call to its own closing line, with the blank line above it", () => {
		const text = `describe("a", () => {
	it("keeps", () => {
		run(() => {});
	});

	it("goes", () => {
		each(() => {
			run();
		});
	});

	it("stays", () => {});
});`;

		expect(edited(text, { block: 'it("goes"' })).toBe(`describe("a", () => {
	it("keeps", () => {
		run(() => {});
	});

	it("stays", () => {});
});`);
	});

	it("refuses an edit that finds nothing, naming the file and the option", () => {
		for (const edit of [
			{ from: "b", to: "c" },
			{ lines: /b/ },
			{ block: "b(" },
		]) {
			expect(() => edited("a", edit)).toThrow(/^a\.ts: --x cannot find /);
		}
	});
});
