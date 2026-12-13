// Template script: part of the agent workflow every Project starts with.
// Whether two versions of a Vitest config list different `include` or `exclude` globs. Narrowing `include`
// or widening `exclude` stops tests from running without deleting one.
const globLists = (source: string): string[] =>
	(source.match(/\b(?:include|exclude)\s*:\s*\[[^\]]*\]/g) ?? [])
		.map((list) => list.replace(/\s+/g, ""))
		.sort();

export const testsWeakenedConfigIsChanged = ({
	base,
	head,
}: {
	base: string;
	head: string;
}): boolean => globLists(base).join("\n") !== globLists(head).join("\n");
