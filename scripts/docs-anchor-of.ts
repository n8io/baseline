// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// GitHub's heading anchors: lower case, punctuation dropped, spaces turned into hyphens.
export const docsAnchorOf = (heading: string): string =>
	heading
		.trim()
		.toLowerCase()
		.replace(/`/g, "")
		.replace(/[^\p{L}\p{N}\s-]/gu, "")
		.replace(/\s/g, "-");
