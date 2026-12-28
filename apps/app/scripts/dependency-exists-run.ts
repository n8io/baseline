// Template script: part of the agent workflow every Project starts with.
// Fails when a pull request adds a dependency that is not on npm, was first published less than
// minimumReleaseAge ago (a hallucinated or typo-squatted name), aliases another name or comes from git or a URL
// without dependencies-allowed.json saying so. Usage: node scripts/dependency-exists-run.ts [--base origin/main]
// Exit code 0: every added dependency passes, 1: one does not. Needs git history and registry.npmjs.org.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { argsParse } from "./args.ts";
import {
	type DependencyExistsAdded,
	dependencyExistsAddedTarget,
} from "./dependency-exists-added.ts";
import { dependencyExistsChanged } from "./dependency-exists-changed.ts";
import { dependencyExistsCheck } from "./dependency-exists-check.ts";
import { dependencyExistsPolicy } from "./dependency-exists-policy.ts";
import { dependencyExistsRegistry } from "./dependency-exists-registry.ts";

const excluded = (name: string, patterns: string[]): boolean =>
	patterns.some((pattern) =>
		pattern.endsWith("*")
			? name.startsWith(pattern.slice(0, -1))
			: name === pattern,
	);

// The reason the nearest dependencies-allowed.json at or above a manifest gives a dependency.
const allowedReason = (manifestPath: string, name: string): string | null => {
	let folder = dirname(manifestPath);
	while (
		folder !== "." &&
		!existsSync(join(folder, "dependencies-allowed.json"))
	)
		folder = dirname(folder);
	const path = join(folder, "dependencies-allowed.json");
	if (!existsSync(path)) return null;
	const allowed = JSON.parse(readFileSync(path, "utf8")) as Record<
		string,
		string
	>;
	return allowed[name] ?? null;
};

const problemFind = async ({
	name,
	path,
	policy,
	spec,
}: DependencyExistsAdded & {
	path: string;
	policy: ReturnType<typeof dependencyExistsPolicy>;
}): Promise<string | null> => {
	const target = dependencyExistsAddedTarget({
		name,
		reason: allowedReason(path, name),
		spec,
	});
	if (target.problem !== null) return target.problem;
	// A listed git or URL source has nothing to ask the registry.
	if (target.spec.includes(":") || target.spec.includes("/")) return null;
	return dependencyExistsCheck({
		minutes: policy.minutes,
		name: target.name,
		now: Date.now(),
		packument: await dependencyExistsRegistry({ name: target.name }),
		skipAge: excluded(target.name, policy.exclude),
		spec: target.spec,
	});
};

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: { base: { default: "origin/main", type: "string" } },
		usage: "Usage: node scripts/dependency-exists-run.ts [--base <ref>]",
	});
	if (args !== undefined) {
		// The policy comes from the base ref, so a pull request cannot loosen the age it is checked against.
		const policy = dependencyExistsPolicy(
			execFileSync("git", ["show", `${args.values.base}:pnpm-workspace.yaml`], {
				encoding: "utf8",
			}),
		);
		const added = dependencyExistsChanged(args.values.base);
		const problems = (
			await Promise.all(
				added.map(async ({ name, path, spec }) => {
					const problem = await problemFind({ name, path, policy, spec });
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
