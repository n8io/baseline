// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// A `## Removed tests` heading with a line of reason under it, up to the next heading. Comments and
// code fences are dropped first, so a heading or reason hidden in one does not count.
export const testsWeakenedHasRemovedSection = (body: string): boolean => {
	const visible = body
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1.*$/gm, "");
	const parts = visible.split(/^#{1,6}[ \t]+Removed tests[ \t]*$/im);

	return (
		parts.length > 1 &&
		parts
			.slice(1)
			.some((part) => (part.split(/^#{1,6}[ \t]/m)[0] ?? "").trim() !== "")
	);
};
