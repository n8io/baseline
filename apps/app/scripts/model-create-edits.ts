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

const blockDrop = (text: string, block: string): string | undefined => {
	const lines = text.split("\n");
	const start = lines.findIndex((line) => line.trimStart().startsWith(block));
	const indent = /^\t*/.exec(lines[start] ?? "")?.[0] ?? "";
	const end = lines.findIndex(
		(line, index) => index > start && line === `${indent}});`,
	);
	if (start === -1 || end === -1) return undefined;
	// The blank line that set the block apart goes with it.
	const from = lines[start - 1] === "" ? start - 1 : start;
	return [...lines.slice(0, from), ...lines.slice(end + 1)].join("\n");
};

// The text with the edit made, or undefined when the text holds nothing for it to change.
const editApply = (text: string, edit: ModelEdit): string | undefined => {
	if ("block" in edit) return blockDrop(text, edit.block);
	if ("lines" in edit) {
		const lines = text.split("\n");
		const kept = lines.filter((line) => !edit.lines.test(line));
		return kept.length === lines.length ? undefined : kept.join("\n");
	}
	if (!text.includes(edit.from)) return undefined;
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
		if (after === undefined) {
			throw new Error(`${path}: ${option} cannot find ${editName(edit)}`);
		}
		return after;
	}, text),
});
