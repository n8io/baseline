// Template script: part of the agent workflow every Project starts with.
// Fails when a pull request adds a dependency that is not on npm, was first published less than
// minimumReleaseAge ago (a hallucinated or typo-squatted name; an alias is checked by its real name) or comes
// from git, a URL or jsr without dependencies-allowed.json quoting the spec.
// Usage: node scripts/dependency-exists-run.ts [--base origin/main]
// Exit code 0: every added dependency passes, 1: one does not. Needs git history and registry.npmjs.org.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { argsParse } from "./args.ts";
import { dependencyExistsChanged } from "./dependency-exists-changed.ts";
import { dependencyExistsPolicy } from "./dependency-exists-policy.ts";
import { dependencyExistsProblem } from "./dependency-exists-problem.ts";
import { dependencyExistsWorkspaceAdded } from "./dependency-exists-workspace.ts";

// The reason the nearest dependencies-allowed.json at or above a manifest gives a dependency.
const allowedReason = (manifestPath: string, name: string): string | null => {
	for (let folder = dirname(manifestPath); ; folder = dirname(folder)) {
		const path = join(folder, "dependencies-allowed.json");
		if (existsSync(path))
			return (
				(JSON.parse(readFileSync(path, "utf8")) as Record<string, string>)[
					name
				] ?? null
			);
		if (folder === ".") return null;
	}
};

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: { base: { default: "origin/main", type: "string" } },
		usage: "Usage: node scripts/dependency-exists-run.ts [--base <ref>]",
	});
	if (args !== undefined) {
		// The policy comes from the base ref, so a pull request cannot loosen the age it is checked against.
		const workspaceBase = execFileSync(
			"git",
			["show", `${args.values.base}:pnpm-workspace.yaml`],
			{ encoding: "utf8" },
		);
		const policy = dependencyExistsPolicy(workspaceBase);
		// Catalog and override entries are packages too, so a change to pnpm-workspace.yaml is checked like a package.json.
		const added = [
			...dependencyExistsChanged(args.values.base),
			...dependencyExistsWorkspaceAdded({
				base: workspaceBase,
				head: readFileSync("pnpm-workspace.yaml", "utf8"),
			}).map((entry) => ({ ...entry, path: "pnpm-workspace.yaml" })),
		];
		const cache: Parameters<typeof dependencyExistsProblem>[0]["cache"] =
			new Map();
		const problems = (
			await Promise.all(
				added.map(async ({ name, path, spec }) => {
					const problem = await dependencyExistsProblem({
						cache,
						name,
						policy,
						reason: allowedReason(path, name),
						spec,
					});
					return problem === null ? null : `${path}: ${problem}`;
				}),
			)
		).filter((problem) => problem !== null);
		for (const problem of problems) console.log(`fail: ${problem}`);
		if (problems.length === 0)
			console.log(`ok: ${added.length} added dependencies checked`);
		process.exitCode = problems.length === 0 ? 0 : 1;
	}
}
