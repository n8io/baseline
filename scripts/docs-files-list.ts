// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The tracked Markdown files whose links the docs checks read. Changelogs quote old paths on purpose; the Template's
// docs name Project paths that the monorepo lacks.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const skipped = /(^|\/)CHANGELOG\.md$|^\.changeset\/|^apps\/app\/docs\//;

export const docsFilesList = (): string[] =>
	execFileSync("git", ["ls-files", "*.md"], { cwd: root, encoding: "utf8" })
		.split("\n")
		.filter((file) => file !== "" && !skipped.test(file));
