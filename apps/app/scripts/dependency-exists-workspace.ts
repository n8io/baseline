// Template script: part of the agent workflow every Project starts with.
// The catalog and override entries of pnpm-workspace.yaml that a change adds or changes. Each one is a package
// pnpm installs, so the dependency guard checks it like a package.json entry. Throws on a file it cannot parse,
// so an unreadable file fails the check instead of passing it.
import { parse } from "yaml";
import type { DependencyExistsAdded } from "./dependency-exists-added.ts";

type WorkspaceEntry = { key: string; name: string; spec: string };

const objectOf = (value: unknown): Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};

// The package name in an override selector: `lodash@<4`, `@scope/tool`, or `parent>lodash@^1`.
const packageNameOf = (selector: string): string => {
	const last = selector.split(">").pop() ?? selector;
	const at = last.lastIndexOf("@");
	return at > 0 ? last.slice(0, at) : last;
};

const workspaceRead = (text: string): unknown => {
	try {
		return parse(text);
	} catch (error) {
		throw new TypeError(
			`dependencyExistsWorkspaceAdded: pnpm-workspace.yaml does not parse: ${String(error)}`,
		);
	}
};

const entriesOf = (workspace: unknown): WorkspaceEntry[] => {
	const root = objectOf(workspace);
	const plain = Object.entries(objectOf(root["catalog"])).map(
		([name, spec]) => ({ key: `catalog ${name}`, name, spec }),
	);
	const named = Object.entries(objectOf(root["catalogs"])).flatMap(
		([catalog, entries]) =>
			Object.entries(objectOf(entries)).map(([name, spec]) => ({
				key: `catalogs ${catalog} ${name}`,
				name,
				spec,
			})),
	);
	const overrides = Object.entries(objectOf(root["overrides"])).map(
		([selector, spec]) => ({
			key: `overrides ${selector}`,
			name: packageNameOf(selector),
			spec,
		}),
	);
	return [...plain, ...named, ...overrides].filter(
		(entry): entry is WorkspaceEntry => typeof entry.spec === "string",
	);
};

// The entries `head` has that `base` lacks or spells differently. A `null` base is a file new on this branch.
export const dependencyExistsWorkspaceAdded = ({
	base,
	head,
}: {
	base: string | null;
	head: string;
}): DependencyExistsAdded[] => {
	const before = new Map(
		base === null
			? []
			: entriesOf(workspaceRead(base)).map(({ key, spec }) => [key, spec]),
	);
	return entriesOf(workspaceRead(head))
		.filter((entry) => before.get(entry.key) !== entry.spec)
		.map(({ name, spec }) => ({ name, spec }));
};
