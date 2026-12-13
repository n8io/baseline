import { execFileSync } from "node:child_process";

// Runs one docker command and returns its trimmed output; a failing command throws.
export const dockerRun = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8", stdio: "pipe" }).trim();
