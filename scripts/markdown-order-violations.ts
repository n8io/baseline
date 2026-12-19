// Finds order-free lists in Markdown that are not alphabetical. A table or bullet list is checked
// when every row starts with a code span (`name` or [`name`](link)), in the first or second column
// of a table. A list whose order matters carries `<!-- ordered: why -->` on the line before it.
export type MarkdownOrderViolation = {
	expected: string[];
	found: string[];
	line: number;
};

const orderedMarker = /^<!--\s*ordered:/;
const keyOf = (cell: string): string | null =>
	/^\s*(?:-\s+)?\[?`([a-z][a-z0-9-]*)`/.exec(cell)?.[1] ?? null;
const cellsOf = (row: string): string[] =>
	row
		.trim()
		.replace(/^\|/, "")
		.replace(/\|$/, "")
		.split(/(?<!\\)\|/);
const isTableRow = (line: string): boolean => line.trimStart().startsWith("|");
const isSeparator = (line: string): boolean =>
	/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes("-");
const compare = (a: string, b: string): number =>
	a.toLowerCase() < b.toLowerCase()
		? -1
		: a.toLowerCase() > b.toLowerCase()
			? 1
			: 0;

const violationOf = (
	keys: string[],
	line: number,
): MarkdownOrderViolation | null => {
	const expected = [...keys].sort(compare);
	return expected.every((key, index) => key === keys[index])
		? null
		: { expected, found: keys, line };
};

export const markdownOrderViolations = (
	text: string,
): MarkdownOrderViolation[] => {
	const lines = text.split("\n");
	const found: MarkdownOrderViolation[] = [];
	let fenced = false;
	let index = 0;
	while (index < lines.length) {
		const line = lines[index] ?? "";
		if (/^\s*(```|~~~)/.test(line)) {
			fenced = !fenced;
			index++;
			continue;
		}
		const exempt = orderedMarker.test(
			(lines.slice(0, index).findLast((l) => l.trim() !== "") ?? "").trim(),
		);
		const next = lines[index + 1] ?? "";
		if (!fenced && isTableRow(line) && isSeparator(next)) {
			let end = index + 2;
			while (end < lines.length && isTableRow(lines[end] ?? "")) end++;
			const rows = lines.slice(index + 2, end).map(cellsOf);
			const column = [0, 1].find((c) =>
				rows.every((row) => keyOf(row[c] ?? "") !== null),
			);
			if (!exempt && column !== undefined && rows.length > 1) {
				const hit = violationOf(
					rows.map((row) => keyOf(row[column] ?? "") ?? ""),
					index + 1,
				);
				if (hit) found.push(hit);
			}
			index = end;
			continue;
		}
		if (!fenced && /^- /.test(line)) {
			let end = index;
			while (end < lines.length && /^- /.test(lines[end] ?? "")) {
				end++;
				while (/^\s+\S/.test(lines[end] ?? "")) end++;
			}
			const items = lines.slice(index, end).filter((l) => /^- /.test(l));
			const keys = items.map(keyOf);
			if (!exempt && items.length > 2 && keys.every((key) => key !== null)) {
				const hit = violationOf(keys as string[], index + 1);
				if (hit) found.push(hit);
			}
			index = end;
			continue;
		}
		index++;
	}
	return found;
};
