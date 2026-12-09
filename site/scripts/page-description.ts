// A page's meta description, for search results and link previews: the document's first prose
// paragraph as plain text, cut to whole words within `max` characters. Skips headings, code, HTML,
// tables, quotes, images and an ADR's `Status:` line. Throws when the document has no prose.
export const pageDescriptionFind = (markdown: string, max = 160): string => {
	const lines = markdown.split("\n");
	const prose = (line: string) =>
		line.trim() !== "" && !/^\s*(#|```|~~~|<|\||>|!\[|Status:)/.test(line);
	const start = lines.findIndex(prose);
	if (start === -1) {
		throw new Error("pageDescriptionFind: the document has no prose paragraph");
	}
	const end = lines.findIndex(
		(line, index) => index > start && line.trim() === "",
	);
	const text = lines
		.slice(start, end === -1 ? undefined : end)
		.join(" ")
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/<[^>]+>/g, "")
		.replace(/(\*\*|__|`|_)/g, "")
		.replace(/\s+/g, " ")
		.trim();
	if (text.length <= max) return text;
	const cut = text.slice(0, max - 1);

	return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:.]+$/, "")}…`;
};
