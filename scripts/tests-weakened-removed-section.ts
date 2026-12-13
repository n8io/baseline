// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The text under a `## Removed tests` heading, up to the next heading, or "" when there is none. Comments and
// code fences are dropped first, so a heading or reason hidden in one does not count.
export const testsWeakenedRemovedSection = (body: string): string => {
	const visible = body
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1.*$/gm, "");

	return visible
		.split(/^#{1,6}[ \t]+Removed tests[ \t]*$/im)
		.slice(1)
		.map((part) => (part.split(/^#{1,6}[ \t]/m)[0] ?? "").trim())
		.join("\n");
};
