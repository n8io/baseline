// Template script: part of the agent workflow every Project starts with.
// Why an added dependency must not be installed, or null when it may be. A registry spec, aliases by their real
// name, is checked against npm; a listed git, URL or jsr spec has nothing to ask it.
import {
	type DependencyExistsAdded,
	dependencyExistsAddedTarget,
} from "./dependency-exists-added.ts";
import { dependencyExistsCheck } from "./dependency-exists-check.ts";
import type { DependencyExistsPolicy } from "./dependency-exists-policy.ts";
import { dependencyExistsRegistry } from "./dependency-exists-registry.ts";

const excluded = (name: string, patterns: string[]): boolean =>
	patterns.some((pattern) =>
		pattern.endsWith("*")
			? name.startsWith(pattern.slice(0, -1))
			: name === pattern,
	);

export const dependencyExistsProblem = async ({
	cache = null,
	fetcher = null,
	name,
	policy,
	reason = null,
	spec,
}: DependencyExistsAdded & {
	cache?: Parameters<typeof dependencyExistsRegistry>[0]["cache"];
	fetcher?: typeof fetch | null;
	policy: DependencyExistsPolicy;
	reason?: string | null;
}): Promise<string | null> => {
	const target = dependencyExistsAddedTarget({ name, reason, spec });
	if (target.problem !== null) return target.problem;
	if (target.spec.includes(":") || target.spec.includes("/")) return null;
	return dependencyExistsCheck({
		minutes: policy.minutes,
		name: target.name,
		now: Date.now(),
		packument: await dependencyExistsRegistry({
			cache,
			fetcher: fetcher ?? fetch,
			name: target.name,
		}),
		skipAge: excluded(target.name, policy.exclude),
		spec: target.spec,
	});
};
