// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// A pull request body names what it ran: the `## Evidence` section holds more than the template's
// comment, and at least one fenced code block with a command line (`$ pnpm check`) and its output in it.
const sectionPattern = /^## Evidence[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m;
const fenceBlocks = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm;
const commentPattern = /<!--[\s\S]*?-->/g;
const fencePattern = /^(`{3,}|~{3,})[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm;
const commandPattern = /^\$ \S/;

// A block shows a run when it has a `$ ` command line and at least one other non-empty line: the output.
const runShown = (block: string): boolean => {
	const lines = block
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "");
	return (
		lines.some((line) => commandPattern.test(line)) &&
		lines.some((line) => !commandPattern.test(line))
	);
};

export const prEvidenceCheck = (body: string): string[] => {
	// A line inside a fenced block, such as pasted Markdown output, must not end the section.
	const section = sectionPattern.exec(
		body
			.replaceAll("\r\n", "\n")
			.replace(fenceBlocks, (block) =>
				block.replaceAll("\n## ", "\n\u0000## "),
			),
	);
	if (section === null) return ["the body has no `## Evidence` section"];
	const text = (section[1] ?? "").replace(commentPattern, "").trim();
	if (text === "") return ["the `## Evidence` section is empty"];
	const shown = [...text.matchAll(fencePattern)].some((fence) =>
		runShown(fence[2] ?? ""),
	);
	if (!shown) {
		return [
			"the `## Evidence` section has no code block with a command line and its output (paste `$ <command>` and what it printed between ``` fences)",
		];
	}
	return [];
};
