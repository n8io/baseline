// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
import { execFileSync } from "node:child_process";

// Runs `gh` and returns what it printed.
export const ghRun = (args: string[]): string =>
	execFileSync("gh", args, { encoding: "utf8" });
