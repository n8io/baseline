// Template script: part of the agent workflow every Project starts with.
// A package's registry document, or null when the registry has no such package (404).
export type DependencyExistsPackument = {
	time?: Record<string, string>;
	versions?: Record<string, unknown>;
};

export const dependencyExistsRegistry = async ({
	fetcher = fetch,
	name,
}: {
	fetcher?: typeof fetch;
	name: string;
}): Promise<DependencyExistsPackument | null> => {
	// A scoped name is one path segment: @scope%2Fname.
	const url = new URL(
		`/${name.replace("/", "%2F")}`,
		"https://registry.npmjs.org",
	);
	const response = await fetcher(url);
	if (response.status === 404) return null;
	if (!response.ok)
		throw new Error(`registry answered ${response.status} for ${name}`);
	return (await response.json()) as DependencyExistsPackument;
};
