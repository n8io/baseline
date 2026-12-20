import { describe, expect, it } from "vitest";
import { prBodyDraft } from "../scripts/pr-body-draft.ts";
import { prEvidenceCheck } from "../scripts/pr-evidence-check.ts";
import { prTierCheck } from "../scripts/pr-tier-check.ts";
import { prTodoCheck } from "../scripts/pr-todo-check.ts";

describe("pr-body-draft", () => {
	it("names the computed tier so pr-tier passes, and adds the High section", () => {
		const paths = [".github/workflows/ci.yml"];
		const body = prBodyDraft({ paths, title: "✨ x", weakened: [] });
		expect(body).toContain("## Risk tier\n\nHigh");
		expect(body).toContain("## Why this is safe");
		expect(
			prTierCheck({ body, paths }).filter((p) => p.includes("Risk tier")),
		).toEqual([]);
	});

	it("lists each weakened test and a bug fix gets its section", () => {
		const body = prBodyDraft({
			paths: ["a.ts"],
			title: "🐛 x",
			weakened: ["a.test.ts: test file deleted"],
		});
		expect(body).toContain("- a.test.ts: TODO why");
		expect(body).toContain("## No failing test");
	});

	it("fails the evidence and TODO checks until the author fills it in", () => {
		const body = prBodyDraft({ paths: ["a.ts"], title: "✨ x", weakened: [] });
		expect(
			prEvidenceCheck(body).length > 0 || prTodoCheck(body).length > 0,
		).toBe(true);
		expect(prTodoCheck(body).length).toBeGreaterThan(0);
		expect(prTodoCheck("## Evidence\nall good")).toEqual([]);
	});
});
