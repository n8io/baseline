import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoFilesIn } from "./repo-files.ts";
import { repoRoot } from "./repo-root.ts";

// docs/agents: a procedure is a skill a person starts, never one the model picks up by itself, so
// every SKILL.md in the repository says `disable-model-invocation: true` in its front matter.
const manualOnly = /^disable-model-invocation: true$/m;

const skillsNotManualOnly = (
	files: readonly { name: string; text: string }[],
): string[] =>
	files
		.filter(({ text }) => !manualOnly.test(text.split("\n---")[0] ?? ""))
		.map(({ name }) => name);

describe("skills", () => {
	it("flags a skill that the model may start", () => {
		expect(
			skillsNotManualOnly([
				{ name: "a/SKILL.md", text: "---\nname: a\n---\nbody" },
				{
					name: "b/SKILL.md",
					text: "---\nname: b\ndisable-model-invocation: true\n---\nbody",
				},
			]),
		).toEqual(["a/SKILL.md"]);
	});

	it("keeps every committed skill manual only", () => {
		const skills = [".claude", "apps"]
			.flatMap((root) => repoFilesIn(root))
			.filter((name) => /(^|\/)\.claude\/skills\/[^/]+\/SKILL\.md$/.test(name))
			.map((name) => ({
				name,
				text: readFileSync(path.join(repoRoot, name), "utf8"),
			}));
		expect(skills.length).toBeGreaterThan(0);
		expect(skillsNotManualOnly(skills)).toEqual([]);
	});
});
