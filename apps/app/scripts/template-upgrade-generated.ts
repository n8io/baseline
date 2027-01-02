// template-upgrade's keeps for what bots write in a Project: the dependency ranges Dependabot moves and the
// overrides security-fix.yml adds. Both renders get the Project's version, so an upgrade meets no conflict
// in them and can run without a person.
import semver from "semver";
import type { TemplateFile } from "./template-render-types.ts";
import { dependencyFields } from "./template-upgrade-imports.ts";

type Manifest = Partial<
	Record<(typeof dependencyFields)[number], Record<string, string>>
>;

// The higher of two ranges by the lowest version each allows; none when one is no range (an npm alias, a git
// URL, `workspace:`), since a person chose it and has to choose again.
const rangeHigher = (project: string, template: string): string | undefined => {
	if (semver.validRange(project) === null) return undefined;
	if (semver.validRange(template) === null) return undefined;
	const own = semver.minVersion(project);
	const next = semver.minVersion(template);
	if (own === null || next === null) return undefined;
	return semver.gt(own, next) ? project : template;
};

const textOf = (files: TemplateFile[], path: string): string | undefined =>
	files.find((file) => file.path === path)?.text;

const textReplace = ({
	files,
	path,
	text,
}: {
	files: TemplateFile[];
	path: string;
	text: string;
}): TemplateFile[] =>
	files.map((file) => (file.path === path ? { ...file, text } : file));

type Renders = { from: TemplateFile[]; to: TemplateFile[] };

// A range the Project moved (Dependabot, `pnpm audit --fix`) counts as the old release's too. Where the
// Template moved it as well, the target has the higher of the two; where it did not, the Project's stays, even a
// lower one a person held back. A dependency only one side has, or a fork the Template moves, is left to the merge.
export const rangesKeep = ({
	from,
	path,
	project,
	to,
}: Renders & { path: string; project: string }): Renders => {
	const fromText = textOf(from, path);
	const toText = textOf(to, path);
	if (fromText === undefined || toText === undefined) return { from, to };
	const own: Manifest = JSON.parse(project);
	const before: Manifest = JSON.parse(fromText);
	const after: Manifest = JSON.parse(toText);
	for (const section of dependencyFields) {
		const beforeRanges = before[section] ?? {};
		const afterRanges = after[section] ?? {};
		for (const [name, range] of Object.entries(own[section] ?? {})) {
			const old = beforeRanges[name];
			const next = afterRanges[name];
			if (old === undefined || next === undefined || old === range) continue;
			const target = old === next ? range : rangeHigher(range, next);
			if (target === undefined) continue;
			beforeRanges[name] = range;
			afterRanges[name] = target;
		}
	}
	const manifestText = (manifest: Manifest) =>
		`${JSON.stringify(manifest, null, "\t")}\n`;
	return {
		from: textReplace({ files: from, path, text: manifestText(before) }),
		to: textReplace({ files: to, path, text: manifestText(after) }),
	};
};

// security-fix.yml's own overrides: keys shaped `name@<range>`, the pattern its `sed` line drops.
const overrideAuto = /^ {2}[^ #:][^:]*@[<>=][^:]*: .*\n?/gm;

// Both renders end with the Project's own, as the Project's file does. The target adds one the Template gained
// since, so its new dependencies still pass `pnpm audit`; it goes right under `overrides:`, where a Project's
// additions at the end of the file cannot conflict with it. The next security-fix run drops what is spare.
export const overridesKeep = ({
	from,
	project,
	to,
}: Renders & { project: string }): Renders => {
	const path = "pnpm-workspace.yaml";
	const autoRead = (text: string): string[] =>
		(text.match(overrideAuto) ?? []).map((line) => line.trimEnd());
	const keyOf = (line: string): string => line.slice(0, line.lastIndexOf(": "));
	const own = autoRead(project);
	const known = new Set(
		[...own, ...autoRead(textOf(from, path) ?? "")].map(keyOf),
	);
	const gained = autoRead(textOf(to, path) ?? "").filter(
		(line) => !known.has(keyOf(line)),
	);
	const write = (files: TemplateFile[], added: string[]): TemplateFile[] => {
		const text = textOf(files, path);
		if (text === undefined) return files;
		const rest = text
			.replace(overrideAuto, "")
			.replace(/^overrides:$/m, (key) => [key, ...added].join("\n"))
			.trimEnd();
		return textReplace({
			files,
			path,
			text: `${[rest, ...own].join("\n")}\n`,
		});
	};
	return { from: write(from, []), to: write(to, gained) };
};
