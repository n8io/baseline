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

// The package an override selector names: the child after a parent (`parent>child`), without its range. A `>`
// that a range starts (`css-what@>=2.0.0`) is not a parent, because no package name follows it.
const packageNameOf = (selector: string): string => {
	const child = selector.split(/>(?=[@A-Za-z_])/).pop() ?? selector;
	return /^(@?[^@]+)/.exec(child)?.[1] ?? child;
};

// Sections pnpm installs from that the guard does not read, so a change to one is refused.
const unreadSections = ["configDependencies", "packageExtensions"];

// A section that is present but not a mapping is refused, so the guard never reads it as empty.
const sectionRead = (name: string, value: unknown): Record<string, unknown> => {
	if (value === undefined || value === null) return {};
	if (typeof value !== "object" || Array.isArray(value))
		throw new TypeError(
			`dependencyExistsWorkspaceAdded: pnpm-workspace.yaml ${name} must be a mapping`,
		);
	return value as Record<string, unknown>;
};

const entriesOf = (workspace: unknown): WorkspaceEntry[] => {
	const root = objectOf(workspace);
	const sections: [string, Record<string, unknown>][] = [
		["catalog", sectionRead("catalog", root["catalog"])],
		...Object.entries(sectionRead("catalogs", root["catalogs"])).map(
			([catalog, entries]): [string, Record<string, unknown>] => [
				`catalogs ${catalog}`,
				sectionRead(`catalogs ${catalog}`, entries),
			],
		),
		["overrides", sectionRead("overrides", root["overrides"])],
	];
	return sections.flatMap(([section, entries]) =>
		Object.entries(entries).map(([selector, spec]) => {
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

export const dependencyExistsWorkspaceAdded = ({
	base,
	head,
}: {
	base: string;
	head: string;
}): DependencyExistsAdded[] => {
	const baseRoot = objectOf(workspaceRead(base));
	const headRoot = objectOf(workspaceRead(head));
	for (const section of unreadSections)
		if (JSON.stringify(baseRoot[section]) !== JSON.stringify(headRoot[section]))
			throw new TypeError(
				`dependencyExistsWorkspaceAdded: pnpm-workspace.yaml changes ${section}, which the guard does not check`,
			);
	const before = new Map(
		entriesOf(baseRoot).map(({ key, spec }) => [key, spec]),
	);
	return entriesOf(headRoot)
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

const workspaceRead = (text: string): Record<string, unknown> => {
	let workspace: unknown;
	try {
		workspace = parse(text);
	} catch (error) {
		throw new TypeError(
			`dependencyExistsWorkspaceAdded: pnpm-workspace.yaml does not parse: ${String(error)}`,
		);
	}
	if (workspace === null || workspace === undefined) return {};
	if (typeof workspace !== "object" || Array.isArray(workspace))
		throw new TypeError(
			"dependencyExistsWorkspaceAdded: pnpm-workspace.yaml root must be a mapping",
		);
	if (hasMergeKey(workspace) || "include" in workspace)
		throw new TypeError(
			"dependencyExistsWorkspaceAdded: pnpm-workspace.yaml uses a YAML merge key or an include, which the guard does not follow",
		);
	return workspace as Record<string, unknown>;
};
