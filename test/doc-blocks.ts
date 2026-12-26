import { readFileSync } from "node:fs";

// For the tests that hold a page of apps/app/docs/agents to the render fixture's code.
const fixture = new URL("render/second-context/", import.meta.url);

// The new side of each hunk the fixture's patch makes to path, hunks apart.
export const docBlocksPatchedRead = (name: string, path: string): string[] => {
	const patch = readFileSync(new URL(name, fixture), "utf8");
	const hunks: string[] = [];
	let inFile = false;
	for (const line of patch.split("\n")) {
		if (line.startsWith("diff --git ")) {
			inFile = line === `diff --git a/${path} b/${path}`;
		} else if (inFile && line.startsWith("@@")) {
			hunks.push("");
		} else if (inFile && hunks.length > 0 && /^[ +]/.test(line)) {
			hunks[hunks.length - 1] += `${line.slice(1)}\n`;
		}
	}
	return hunks;
};

// Whitespace and trailing commas dropped: Biome reformats both the quoted and the generated code.
export const docBlocksFormatDrop = (text: string): string =>
	text.replaceAll(/\s+/g, "").replaceAll(/,(?=[)\]}>]|$)/g, "");

// Each ts block of a page: the path its first line names, and its code.
export const docBlocksRead = (text: string) =>
	[...text.matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map(([, body = ""]) => {
		const [first = "", ...rest] = body.split("\n");
		return {
			path: /^\/\/ (src\/\S+\.ts)$/.exec(first)?.[1],
			code: rest.join("\n"),
		};
	});
