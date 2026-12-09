import { expect, it } from "vitest";
import { landingTextSplit } from "./landing-text.ts";

it("splits a text at its backtick spans", () => {
	expect(landingTextSplit("run `pnpm dev` now")).toEqual([
		{ code: false, text: "run " },
		{ code: true, text: "pnpm dev" },
		{ code: false, text: " now" },
	]);
});
