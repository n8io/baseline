// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// A bug fix (a pull request titled 🐛 or 🚑) starts with a committed failing test: its first commit changes test
// files only, and no later commit changes a test file that commit touched, unless the body names that path under
// `## Failing test changed` with the reason. A bug no test can reproduce gives its reason under `## No failing test`. Each failure says how to fix it.

import { testsWeakenedFilePattern } from "../apps/app/scripts/tests-weakened-file-pattern.ts";
import { prFixTestTitleIsFix } from "./pr-fix-test-title-is-fix.ts";
import { prSectionRead } from "./pr-section-read.ts";

export type PrFixTestCommit = { files: readonly string[]; sha: string };

const short = (sha: string): string => sha.slice(0, 7);

export const prFixTestCheck = ({
	body,
	commits,
	title,
}: {
	body: string;
	// The pull request's own commits, oldest first, merges left out.
	commits: readonly PrFixTestCommit[];
	title: string;
}): string[] => {
	const [first, ...later] = commits;
	if (!prFixTestTitleIsFix(title) || first === undefined) return [];
	const problems: string[] = [];
	const others = first.files.filter(
		(file) => !testsWeakenedFilePattern.test(file),
	);
	const tests = first.files.filter((file) =>
		testsWeakenedFilePattern.test(file),
	);
	// A bug no test can reproduce (a workflow, a doc, a config value) says so in the body instead.
	const untestable = prSectionRead({ body, heading: "No failing test" });
	if (untestable === "" && (tests.length === 0 || others.length > 0)) {
		problems.push(
			`the first commit ${short(first.sha)} must be the failing test alone, but it changes ${tests.length === 0 ? "no test file" : `non-test files (${others.slice(0, 5).join(", ")})`}: commit the test that reproduces the bug first, alone, then the fix (git rebase to reorder, or restart the branch); if no test can reproduce this bug, say why under \`## No failing test\` in the body`,
		);
	}
	const section = prSectionRead({ body, heading: "Failing test changed" });
	const reason = tests
		.reduce((text, path) => text.replaceAll(path, ""), section)
		.replace(/[\s`"',():.\-*]+/g, "");
	const edits = tests.flatMap((path) => {
		const by = later.find((commit) => commit.files.includes(path));
		return by === undefined ? [] : [{ by, path }];
	});
	for (const { by, path } of edits) {
		if (!section.includes(path)) {
			problems.push(
				`${path} is the failing test from ${short(first.sha)} and ${short(by.sha)} changed it: do not edit it after that commit (move the change into the fix), or name \`${path}\` under \`## Failing test changed\` in the body and say why the first version was wrong`,
			);
		} else if (reason === "") {
			problems.push(
				`\`## Failing test changed\` names ${path} but gives no reason: after the path, say why the first version of the test was wrong`,
			);
		}
	}
	return problems;
};
