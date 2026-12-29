// Template script: part of the agent workflow every Project starts with.
// The catalog and override entries of pnpm-workspace.yaml that a change adds or changes. Each one is a package
// pnpm installs, so the dependency guard checks it like a package.json entry. Throws on a file it cannot parse,
// so an unreadable file fails the check instead of passing it.
import { parse } from "yaml";
import type { DependencyExistsAdded } from "./dependency-exists-added.ts";

type WorkspaceEntry = DependencyExistsAdded & { key: string };

const objectOf = (value: unknown): Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};

// The package name in an override selector: `lodash@<4`, `@scope/tool`, or `parent>lodash@^1`. A parent
// ends at a `>` before any `@`, so the `>` in a range such as `css-what@>=2.0.0` is not one.
const packageNameOf = (selector: string): string =>
	/^(?:[^@]*>)?(@?[^@>]+)/.exec(selector)?.[1] ?? selector;

const entriesOf = (workspace: unknown): WorkspaceEntry[] => {
	const root = objectOf(workspace);
	const sections: [string, unknown][] = [
		["catalog", root["catalog"]],
		...Object.entries(objectOf(root["catalogs"])).map(
			([catalog, entries]): [string, unknown] => [
				`catalogs ${catalog}`,
				entries,
			],
		),
		["overrides", root["overrides"]],
	];
	return sections.flatMap(([section, entries]) =>
		Object.entries(objectOf(entries)).map(([selector, spec]) => {
			if (typeof spec !== "string")
				throw new TypeError(
					`dependencyExistsWorkspaceAdded: ${section} ${selector} must be a string spec, found ${JSON.stringify(spec)}`,
				);
			return {
				key: `${section} ${selector}`,
				name: packageNameOf(selector),
				spec,
			};
		}),
	);
};

// The entries `head` has that `base` lacks or spells differently.
export const dependencyExistsWorkspaceAdded = ({
	base,
	head,
}: {
	base: string;
	head: string;
}): DependencyExistsAdded[] => {
	const before = new Map(
		entriesOf(workspaceRead(base)).map(({ key, spec }) => [key, spec]),
	);
	return entriesOf(workspaceRead(head))
		.filter((entry) => before.get(entry.key) !== entry.spec)
		.map(({ name, spec }) => ({ name, spec }));
};

// pnpm expands a `<<` merge key and reads the files an `include` lists. The guard reads neither, so it refuses both.
const hasMergeKey = (value: unknown): boolean =>
	typeof value === "object" &&
	value !== null &&
	Object.entries(value).some(
		([key, child]) => key === "<<" || hasMergeKey(child),
	);

const workspaceRead = (text: string): unknown => {
	let workspace: unknown;
	try {
		workspace = parse(text);
	} catch (error) {
		throw new TypeError(
			`dependencyExistsWorkspaceAdded: pnpm-workspace.yaml does not parse: ${String(error)}`,
		);
	}
	if (hasMergeKey(workspace) || "include" in objectOf(workspace))
		throw new TypeError(
			"dependencyExistsWorkspaceAdded: pnpm-workspace.yaml uses a YAML merge key or an include, which the guard does not follow",
		);
	return workspace;
};
