// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// A heading and at least one line of reason under it, up to the next heading.
export const testsWeakenedHasRemovedSection = (body: string): boolean =>
	/^#{1,6}[ \t]+Removed tests[ \t]*$/im.test(body) &&
	body
		.split(/^#{1,6}[ \t]+Removed tests[ \t]*$/im)[1]
		?.split(/^#{1,6}[ \t]/m)[0]
		?.replace(/<!--[\s\S]*?-->/g, "")
		.trim() !== "";
