// The body rows of the first pipe table in a Markdown text, each as trimmed cells. The header and
// the `---` separator are dropped. Throws when there is no table or it has no rows.
export const markdownTableRead = (markdown: string): string[][] => {
	const rows = markdown
		.split("\n")
		.filter((line) => line.startsWith("|"))
		.map((line) =>
			line
				.slice(1, line.endsWith("|") ? -1 : undefined)
				.split(/(?<!\\)\|/)
				.map((cell) => cell.trim()),
		)
		.filter((cells) => !cells.every((cell) => /^:?-+:?$/.test(cell)))
		.slice(1);
	if (rows.length === 0) throw new Error("markdownTableRead: no table rows");

	return rows;
};
