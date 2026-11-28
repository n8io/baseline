import { readFileSync } from "node:fs";

// `from "x"`, a bare `import "x"` and a dynamic `import("x")`.
const importPattern = /(?:\bfrom|\bimport)\s*\(?\s*"([^"]+)"/g;

// Every specifier imported by a Package entry and the files it reaches, keyed by file. A Package's
// index.test.ts uses it to prove what its main and testing entries load.
export const entryImportsReach = (
	srcDir: URL,
	entry: string,
): ReadonlyMap<string, readonly string[]> => {
	const seen = new Map<string, readonly string[]>();
	const pending = [entry];
	for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
		if (seen.has(file)) continue;
		const source = readFileSync(new URL(file, srcDir), "utf8");
		const specifiers = [...source.matchAll(importPattern)].map(
			([, specifier]) => specifier ?? "",
		);
		seen.set(file, specifiers);
		pending.push(
			...specifiers.filter((specifier) => specifier.startsWith("./")),
		);
	}
	return seen;
};
