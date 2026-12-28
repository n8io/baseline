// Template script: part of the agent workflow every Project starts with.
// The dependencies a manifest gains against its base (new names, and names whose version spec changed), and
// where a spec installs from. Local specs (workspace, catalog, file, link, portal and patch) are left out.
export type DependencyExistsAdded = { name: string; spec: string };

type Manifest = Record<string, unknown>;

const sections = [
	"dependencies",
	"devDependencies",
	"optionalDependencies",
] as const;

const local = /^((workspace|catalog|file|link|portal|patch):|\.{0,2}\/)/;

// A semver range or dist-tag holds neither ":" nor "/"; a git, URL or user/repo spec holds one.
const direct = /[:/]/;

const alias = /^npm:(@?[^@]+)(?:@(.*))?$/;

const specsRead = (manifest: Manifest | null): Record<string, string> =>
	Object.assign(
		{},
		...sections.map((section) => manifest?.[section] ?? {}),
	) as Record<string, string>;

export const dependencyExistsAdded = ({
	base,
	head,
}: {
	base: Manifest | null;
	head: Manifest;
}): DependencyExistsAdded[] => {
	const before = specsRead(base);
	return Object.entries(specsRead(head))
		.filter(([name, spec]) => before[name] !== spec && !local.test(spec))
		.map(([name, spec]) => ({ name, spec }));
};

// The registry name and range a spec installs. An alias to another name, or a source that is not npm, is a
// problem unless the dependency's dependencies-allowed.json reason quotes the spec in backticks.
export const dependencyExistsAddedTarget = ({
	name,
	reason,
	spec,
}: DependencyExistsAdded & {
	reason?: string | null;
}): DependencyExistsAdded & {
	problem: string | null;
} => {
	const listed = reason?.includes(`\`${spec}\``) ?? false;
	const allow = `quote \`${spec}\` in its dependencies-allowed.json reason to allow it`;
	const [, real, range = ""] = alias.exec(spec) ?? [];
	if (real !== undefined)
		return {
			name: real,
			problem:
				real === name || listed ? null : `${name} installs ${real}: ${allow}`,
			spec: range,
		};
	const problem =
		local.test(spec) || !direct.test(spec) || listed
			? null
			: `${name}@${spec} is not from npm: ${allow}`;
	return { name, problem, spec };
};
