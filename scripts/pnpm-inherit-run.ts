import { processRun } from "../apps/app/scripts/process-run.ts";

// Runs pnpm with its output shown and throws when it fails (apps/app/scripts/pieces-run.ts has a
// pnpmRun that returns the result instead).
export const pnpmInheritRun = (directory: string, args: string[]): void => {
	processRun({
		command: "pnpm",
		args,
		options: { cwd: directory, inherit: true },
	});
};
