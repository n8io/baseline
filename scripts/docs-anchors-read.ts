// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
import { docsAnchorOf } from "./docs-anchor-of.ts";

// The anchors of every heading in a Markdown document, outside code fences.
const isFence = (line: string): boolean => /^\s*(```|~~~)/.test(line);

export const docsAnchorsRead = (markdown: string): Set<string> => {
	let inFence = false;
	const anchors = new Set<string>();
	for (const text of markdown.split("\n")) {
		if (isFence(text)) inFence = !inFence;
		const heading = inFence ? null : /^#{1,6}\s+(.*)$/.exec(text);
		if (heading !== null) anchors.add(docsAnchorOf(heading[1] ?? ""));
	}
	return anchors;
};
