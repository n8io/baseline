// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Checks every relative Markdown link, its #anchor, and every backticked repo path in the tracked Markdown files.
// Usage: node scripts/docs-links-check.ts   Exit code 0: all resolve, 1: some do not.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type DocLink,
	docsAnchorsRead,
	docsLinksRead,
} from "./docs-links-read.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

// Changelogs quote old paths on purpose; the Template's docs name Project paths that the monorepo lacks.
const skipped = /(^|\/)CHANGELOG\.md$|^\.changeset\/|^apps\/app\/docs\//;

// A doc may name a path inside the Template or the site by its own root: `docs/agents/deploy.md` is the Template's.
const pathRoots = [".", "apps/app", "site"];

export const docsFilesList = (): string[] =>
	execFileSync("git", ["ls-files", "*.md"], { cwd: root, encoding: "utf8" })
		.split("\n")
		.filter((file) => file !== "" && !skipped.test(file));

const isExternal = (target: string): boolean =>
	/^(?:[a-z][\w+.-]*:|\/\/)/i.test(target);

const problemOf = ({ file, link }: { file: string; link: DocLink }) => {
	if (link.kind === "path") {
		return pathRoots.some((base) =>
			existsSync(resolve(root, base, link.target)),
		)
			? undefined
			: `${file}:${link.line}: path \`${link.target}\` does not exist`;
	}
	if (isExternal(link.target)) return undefined;
	const [pathPart = "", anchor] = link.target.split("#");
	const target =
		pathPart === ""
			? resolve(root, file)
			: resolve(root, dirname(file), decodeURI(pathPart));
	if (!existsSync(target))
		return `${file}:${link.line}: link ${link.target} does not resolve`;
	if (
		anchor === undefined ||
		!target.endsWith(".md") ||
		statSync(target).isDirectory()
	)
		return undefined;
	return docsAnchorsRead(readFileSync(target, "utf8")).has(anchor)
		? undefined
		: `${file}:${link.line}: link ${link.target} has no such heading`;
};

export const docsLinksCheck = (files: string[] = docsFilesList()): string[] =>
	files.flatMap((file) =>
		docsLinksRead(readFileSync(resolve(root, file), "utf8"))
			.map((link) => problemOf({ file, link }))
			.filter((problem) => problem !== undefined),
	);

if (import.meta.main) {
	const problems = docsLinksCheck();
	for (const problem of problems) console.log(`fail: ${problem}`);
	console.log(`${problems.length} broken doc links or paths`);
	process.exitCode = problems.length > 0 ? 1 : 0;
}
