import { execFileSync } from "node:child_process";
import { unitEnv } from "./unit-env.ts";

// Resolves the env once, with the unit overrides applied, and hands the blob to every worker.
// varlock/auto-load in a worker reuses it only when each of its values matches, so the overrides
// must be in the blob; without this each worker spawns its own `varlock load` (about 6 s a run).
export default function unitEnvGlobalSetup(): void {
	const blob = execFileSync(
		"pnpm",
		["exec", "varlock", "load", "--format", "json-full", "--compact"],
		{ encoding: "utf8", env: { ...process.env, ...unitEnv } },
	);
	process.env["__VARLOCK_ENV"] = blob.trim();
}
