// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// A pull request body with every section the body checks will ask for already in it, so none is found missing in CI:
// the computed risk tier, `## Why this is safe` for a High change, `## Removed tests` naming each weakened test,
// and the bug fix sections for a 🐛 or 🚑 title. Each line left to the author starts with `TODO`.
import { prFixTestTitleIsFix } from "./pr-fix-test-title-is-fix.ts";
import { prTierOf } from "./pr-tier-of.ts";

export const prBodyDraft = ({
	paths,
	title,
	weakened,
}: {
	paths: readonly string[];
	title: string;
	// The files `tests-weakened` flags, as `path: problem` lines.
	weakened: readonly string[];
}): string => {
	const tier = prTierOf(paths);
	const sections = [
		`## Risk tier\n\n${tier}`,
		...(tier === "High"
			? [
					"## Why this is safe\n\nTODO why it cannot do harm, what you checked and what still enforces it.",
				]
			: []),
		"## What changed and why\n\nTODO one or two sentences, then `Closes #N`.",
		"## Evidence\n\n```\n$ pnpm pre-pr --title <title> --body-file <this file>\nTODO paste the output\n```",
		...(weakened.length === 0
			? []
			: [
					`## Removed tests\n\n${weakened.map((line) => `- ${line.split(": ")[0]}: TODO why`).join("\n")}`,
				]),
		...(prFixTestTitleIsFix(title)
			? [
					"## No failing test\n\nTODO delete this section when the first commit is the failing test alone; otherwise why no test can reproduce the bug.",
				]
			: []),
	];
	return `${sections.join("\n\n")}\n`;
};
