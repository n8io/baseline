import { existsSync } from "node:fs";
import { join } from "node:path";
import { processRun } from "../apps/app/scripts/process-run.ts";

export const gitCommitAll = (directory: string, message: string): void => {
	if (!existsSync(join(directory, ".git"))) {
		processRun({
			command: "git",
			args: ["init", "--quiet", "--initial-branch=main"],
			options: {
				cwd: directory,
			},
		});
	}
	processRun({
		command: "git",
		args: ["add", "--all"],
		options: { cwd: directory },
	});
	processRun({
		command: "git",
		args: ["commit", "--quiet", "--message", message],
		options: { cwd: directory },
	});
};
