// Template script: part of the agent workflow every Project starts with.
// The release age pnpm enforces, read from pnpm-workspace.yaml: minimumReleaseAge (minutes) and the
// minimumReleaseAgeExclude patterns, whose names skip the age check.
export type DependencyExistsPolicy = { exclude: string[]; minutes: number };

export const dependencyExistsPolicy = (
	workspaceYaml: string,
): DependencyExistsPolicy => {
	const minutes = Number(
		/^minimumReleaseAge:\s*(\d+)/m.exec(workspaceYaml)?.[1] ?? 0,
	);
	const block =
		/^minimumReleaseAgeExclude:\s*\n((?:[ \t]+-[^\n]*\n?)*)/m.exec(
			workspaceYaml,
		)?.[1] ?? "";
	const exclude = block
		.split("\n")
		.map((line) => /^\s*-\s*["']?([^"'\s#]+)/.exec(line)?.[1])
		.filter((pattern): pattern is string => pattern !== undefined);
	return { exclude, minutes };
};
