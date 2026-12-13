// Template script: part of the agent workflow every Project starts with.
// The registry dependencies a manifest gains against its base: new names, and names whose version spec changed.
// Specs that never reach the registry (workspace, catalog, file, link, git, URL and npm: alias) are left out.
export type DependencyExistsAdded = { name: string; spec: string };

type Manifest = Record<string, unknown>;

const sections = [
	"dependencies",
	"devDependencies",
	"optionalDependencies",
] as const;

const notRegistry =
	/^(workspace|catalog|file|link|portal|patch|git|github|https?|npm|jsr):|^[\w.-]+\/[\w.-]+(#.*)?$/;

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
		.filter(([name, spec]) => before[name] !== spec && !notRegistry.test(spec))
		.map(([name, spec]) => ({ name, spec }));
};
