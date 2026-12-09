// The body of one `## ` section of a Markdown file, up to the next `## ` outside a code fence.
// Throws when the section is missing, so a README that loses one fails the site build.
export const markdownSectionRead = (
	markdown: string,
	heading: string,
): string => {
	const lines = markdown.split("\n");
	const start = lines.indexOf(`## ${heading}`);
	if (start === -1) {
		throw new Error(`markdownSectionRead: no "## ${heading}" section`);
	}
	let fenced = false;
	const body: string[] = [];
	for (const line of lines.slice(start + 1)) {
		if (line.startsWith("```")) fenced = !fenced;
		if (!fenced && line.startsWith("## ")) break;
		body.push(line);
	}

	return body.join("\n").trim();
};
