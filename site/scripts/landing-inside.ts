import { markdownSectionRead } from "./markdown-section.ts";

export type LandingInside = { text: string; title: string }[];

const cellsPerGrid = 9;

// `<code>x</code>` as `x` in backticks, any other tag dropped, and the few entities a cell uses decoded.
const cellText = (html: string): string =>
	html
		.replace(/<code>(.*?)<\/code>/g, "`$1`")
		.replace(/<[^>]+>/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.trim();

// The nine `<td>` cells of `## What's inside`, each a bold title, a `<br>` and a text.
export const landingInsideRead = (readme: string): LandingInside => {
	const cells = [
		...markdownSectionRead(readme, "What's inside").matchAll(
			/<td[^>]*><b>(.*?)<\/b><br>(.*?)<\/td>/gs,
		),
	].map((match) => ({
		text: cellText(match[2] ?? ""),
		title: cellText(match[1] ?? ""),
	}));
	if (cells.length !== cellsPerGrid) {
		throw new Error(
			`landingInsideRead: expected ${cellsPerGrid} cells, found ${cells.length}`,
		);
	}

	return cells;
};
