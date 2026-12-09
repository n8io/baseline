// Where a repository path lives on the site, as a path under the site's base ("packages/result/"),
// or undefined when the site has no page for it and the link goes to GitHub instead.
export const sitePagePathFind = (repoPath: string): string | undefined => {
	const packageName = /^packages\/([\w-]+)(?:\/(?:README\.md)?)?$/.exec(
		repoPath,
	)?.[1];
	if (packageName !== undefined) return `packages/${packageName}/`;
	if (repoPath === "docs/getting-started.md") return "getting-started/";
	if (repoPath === "docs/adr" || repoPath === "docs/adr/README.md") {
		return "decisions/";
	}
	const decision = /^docs\/adr\/(\d{4}-[\w-]+)\.md$/.exec(repoPath)?.[1];

	return decision === undefined ? undefined : `decisions/${decision}/`;
};
