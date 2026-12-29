// Template script: part of the agent workflow every Project starts with.
// A package's registry document, or null when the registry has no such package (404).
export type DependencyExistsPackument = {
	time?: Record<string, string>;
	versions?: Record<string, unknown>;
};

const packumentFetch = async ({
	fetcher,
	name,
}: {
	fetcher: typeof fetch;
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

// With a cache, each name is fetched once, however many dependencies resolve to it.
export const dependencyExistsRegistry = ({
	cache,
	fetcher = null,
	name,
}: {
	cache?: Map<string, Promise<DependencyExistsPackument | null>> | null;
	fetcher?: typeof fetch | null;
	name: string;
}): Promise<DependencyExistsPackument | null> => {
	const packument =
		cache?.get(name) ?? packumentFetch({ fetcher: fetcher ?? fetch, name });
	// mutates: the cache is the point, so a second lookup of the same name finds this promise.
	cache?.set(name, packument);
	return packument;
};
