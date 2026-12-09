// The `versions.json` of the published site: the `v<major>` folders it holds, newest first, and the
// one `latest/` is built from. Every version's header reads it at runtime to list the newer ones.
export type SiteVersions = { latest: string; versions: string[] };

const majorOf = (name: string): number => Number.parseInt(name.slice(1), 10);

export const siteVersionsCreate = ({
	existing,
	release,
}: {
	existing: readonly string[];
	release: string;
}): SiteVersions => {
	const versions = [...new Set([...existing, release])]
		.filter((name) => /^v\d+$/.test(name))
		.sort((left, right) => majorOf(right) - majorOf(left));

	return { latest: versions[0] ?? release, versions };
};
