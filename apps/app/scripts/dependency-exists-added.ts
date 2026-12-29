// Template script: part of the agent workflow every Project starts with.
// The dependencies a manifest gains against its base (new names, and names whose version spec changed), and
// where a spec installs from. Local specs (workspace, catalog, file, link, portal and patch) are left out.
export type DependencyExistsAdded = { name: string; spec: string };

type Manifest = Record<string, unknown>;

const sections = [
	"dependencies",
	"devDependencies",
	"optionalDependencies",
	"peerDependencies",
] as const;

const local = /^((workspace|catalog|file|link|portal|patch):|\.{0,2}\/)/;

// A semver range or dist-tag holds neither ":" nor "/"; a git, URL or user/repo spec holds one.
const direct = /[:/]/;

// An alias whose range comes from the registry too.
const alias = /^npm:(@?[^@:]+)(?:@([^:/]*))?$/;

const specsRead = (
	manifest: Manifest | null,
	section: (typeof sections)[number],
) => (manifest?.[section] ?? {}) as Record<string, string>;

// Each section is compared on its own: merged, a name in a later section would hide the spec pnpm installs.
export const dependencyExistsAdded = ({
	base,
	head,
}: {
	base: Manifest | null;
	head: Manifest;
}): DependencyExistsAdded[] =>
	sections.flatMap((section) => {
		const before = specsRead(base, section);
		return Object.entries(specsRead(head, section))
			.filter(([name, spec]) => before[name] !== spec && !local.test(spec))
			.map(([name, spec]) => ({ name, spec }));
	});

// The registry name and range a spec installs. An alias resolves to its real name. A source that is not npm is a
// problem unless the dependency's dependencies-allowed.json reason quotes the spec in backticks.
export const dependencyExistsAddedTarget = ({
	name,
	reason = null,
	spec,
}: DependencyExistsAdded & {
	reason?: string | null;
}): DependencyExistsAdded & {
	problem: string | null;
} => {
	const [, real, range = ""] = alias.exec(spec) ?? [];
	if (real !== undefined) return { name: real, problem: null, spec: range };
	const problem =
		local.test(spec) || !direct.test(spec) || reason?.includes(`\`${spec}\``)
			? null
			: `${name} installs from ${spec}: git, GitHub, URL and jsr dependencies are refused unless its dependencies-allowed.json reason quotes \`${spec}\``;
	return { name, problem, spec };
};

// Whether a dependencies-allowed.json entry is there to allow a source that is not npm.
export const dependencyExistsAddedIsListed = ({
	name,
	reason = null,
	spec,
}: DependencyExistsAdded & { reason?: string | null }): boolean =>
	dependencyExistsAddedTarget({ name, spec }).problem !== null &&
	dependencyExistsAddedTarget({ name, reason, spec }).problem === null;
