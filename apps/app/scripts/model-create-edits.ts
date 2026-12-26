import type { TemplateFile } from "./template-render-types.ts";

// One change to a Template file. `from` is replaced, once or at every place; `lines` drops the
// lines it matches; `block` drops a call from the line it opens to its `});` at the same indent.
export type ModelEdit =
	| { all?: boolean | null; from: string; to: string }
	| { lines: RegExp }
	| { block: string };

const editName = (edit: ModelEdit): string => {
	if ("from" in edit) return edit.from.trim();
	return "lines" in edit ? String(edit.lines) : edit.block;
};

const blockDrop = (text: string, block: string): string => {
	const lines = text.split("\n");
	const start = lines.findIndex((line) => line.trimStart().startsWith(block));
	const indent = /^\t*/.exec(lines[start] ?? "")?.[0] ?? "";
	const end = lines.findIndex(
		(line, index) => index > start && line === `${indent}});`,
	);
	if (start === -1 || end === -1) return text;
	// The blank line that set the block apart goes with it.
	const from = lines[start - 1] === "" ? start - 1 : start;
	return [...lines.slice(0, from), ...lines.slice(end + 1)].join("\n");
};

const editApply = (text: string, edit: ModelEdit): string => {
	if ("block" in edit) return blockDrop(text, edit.block);
	if ("lines" in edit) {
		return text
			.split("\n")
			.filter((line) => !edit.lines.test(line))
			.join("\n");
	}
	return edit.all
		? text.replaceAll(edit.from, () => edit.to)
		: text.replace(edit.from, () => edit.to);
};

// The text with every edit made. An edit that finds nothing means the Template moved on without
// it, so it throws, naming the option that needed it.
export const modelEditsApply = (
	{ path, text }: TemplateFile,
	{ edits, option }: { edits: readonly ModelEdit[]; option: string },
): TemplateFile => ({
	path,
	text: edits.reduce((before, edit) => {
		const after = editApply(before, edit);
		if (after === before) {
			throw new Error(`${path}: ${option} cannot find ${editName(edit)}`);
		}
		return after;
	}, text),
});
