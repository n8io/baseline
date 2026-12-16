// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The text under a heading of a pull request body, up to the next `#` or `##` heading (a `###` stays inside), or "" when there is none. Comments and
// code fences are dropped first, so a heading or text hidden in one does not count.
const regexEscape = (text: string): string =>
	text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const prSectionRead = ({
	body,
	heading,
}: {
	body: string;
	heading: string;
}): string =>
	body
		.replaceAll("\r\n", "\n")
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1.*$/gm, "")
		.split(new RegExp(`^#{1,6}[ \\t]+${regexEscape(heading)}[ \\t]*$`, "im"))
		.slice(1)
		.map((part) => (part.split(/^#{1,2}[ \t]/m)[0] ?? "").trim())
		.join("\n");
