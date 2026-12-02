// owner/name from a git remote URL (https or ssh).
export const repositoryFromRemote = (url: string): string | null =>
	/github\.com[:/]([^/]+\/[^/]+?)(\.git)?\/?$/.exec(url.trim())?.[1] ?? null;
