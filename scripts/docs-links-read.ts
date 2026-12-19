// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Reads the Markdown links and the backticked repo paths of one document, outside code fences.
export type DocLink = {
	line: number;
	target: string;
	kind: "link" | "path";
};

const linkPattern = /(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const pathPattern =
	/`((?:apps|docs|packages|scripts|site|test|\.github)\/[\w./@-]+\.[a-z]{2,4})`/g;

const isFence = (line: string): boolean => /^\s*(```|~~~)/.test(line);

export const docsLinksRead = (markdown: string): DocLink[] => {
	let inFence = false;
	return markdown.split("\n").flatMap((text, index) => {
		if (isFence(text)) {
			inFence = !inFence;
			return [];
		}
		if (inFence) return [];
		const line = index + 1;
		return [
			...[...text.matchAll(linkPattern)].map(([, target = ""]) => ({
				kind: "link" as const,
				line,
				target,
			})),
			...[...text.matchAll(pathPattern)].map(([, target = ""]) => ({
				kind: "path" as const,
				line,
				target,
			})),
		];
	});
};
