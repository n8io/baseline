import { execFileSync } from "node:child_process";

// Every tracked Markdown file except changelogs, which record what Node was at release time.
export const nodeProseFiles = (root: string): string[] =>
	execFileSync("git", ["ls-files", "-z", "*.md"], {
		cwd: root,
		encoding: "utf8",
	})
		.split("\0")
		.filter((file) => file !== "" && !file.endsWith("CHANGELOG.md"));
