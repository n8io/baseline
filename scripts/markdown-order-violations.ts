// Finds order-free lists in Markdown that are not alphabetical. A table or bullet list is checked
// when every row starts with a lowercase-hyphen code name (`name` or [`name`](link)), in the first
// or second column of a table. A list whose order matters carries `<!-- ordered: why -->` on the
// line before it.
export type MarkdownOrderViolation = {
	expected: string[];
	found: string[];
	line: number;
};

const orderedMarker = /^<!--\s*ordered:/;
const fence = /^\s*(```|~~~)/;
const bullet = /^- /;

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
	a.toLowerCase().localeCompare(b.toLowerCase(), "en");

// The keys when every one is a name, else null.
const keysOf = (cells: string[]): string[] | null => {
	const keys = cells.map(keyOf);
	return keys.every((key) => key !== null)
		? keys.filter((key) => key !== null)
		: null;
};

const violationOf = (
	keys: string[],
	line: number,
): MarkdownOrderViolation | null => {
	const expected = [...keys].sort(compare);
	return expected.every((key, index) => key === keys[index])
		? null
		: { expected, found: keys, line };
};

const exemptBefore = (lines: string[], index: number): boolean =>
	orderedMarker.test(
		(lines.slice(0, index).findLast((line) => line.trim() !== "") ?? "").trim(),
	);

const blockEnd = ({
	inBlock,
	lines,
	start,
}: {
	inBlock: (line: string) => boolean;
	lines: string[];
	start: number;
}): number => {
	let end = start;
	while (end < lines.length && inBlock(lines[end] ?? "")) end++;
	return end;
};

// The keys of a table's rows, from the first of its first two columns that holds names throughout.
const tableKeys = (rows: string[][]): string[] | null => {
	for (const column of [0, 1]) {
		const keys = keysOf(rows.map((row) => row[column] ?? ""));
		if (keys !== null) return keys;
	}
	return null;
};

type Block = { end: number; keys: string[] | null };

const tableAt = (lines: string[], index: number): Block => {
	const end = blockEnd({ inBlock: isTableRow, lines, start: index + 2 });
	return { end, keys: tableKeys(lines.slice(index + 2, end).map(cellsOf)) };
};

const bulletsAt = (lines: string[], index: number): Block => {
	const items: string[] = [];
	let end = index;
	while (bullet.test(lines[end] ?? "")) {
		items.push(lines[end] ?? "");
		end = blockEnd({
			inBlock: (line) => /^\s+\S/.test(line),
			lines,
			start: end + 1,
		});
	}
	return { end, keys: items.length > 2 ? keysOf(items) : null };
};

const blockAt = (lines: string[], index: number): Block | null => {
	const line = lines[index] ?? "";
	if (isTableRow(line) && isSeparator(lines[index + 1] ?? "")) {
		return tableAt(lines, index);
	}
	return bullet.test(line) ? bulletsAt(lines, index) : null;
};

export const markdownOrderViolations = (
	text: string,
): MarkdownOrderViolation[] => {
	const lines = text.split("\n");
	const found: MarkdownOrderViolation[] = [];
	let fenced = false;
	let index = 0;
	while (index < lines.length) {
		fenced = fence.test(lines[index] ?? "") ? !fenced : fenced;
		const block = fenced ? null : blockAt(lines, index);
		if (block === null) {
			index++;
			continue;
		}
		const hit =
			block.keys === null || exemptBefore(lines, index)
				? null
				: violationOf(block.keys, index + 1);
		if (hit !== null) found.push(hit);
		index = block.end;
	}
	return found;
};
