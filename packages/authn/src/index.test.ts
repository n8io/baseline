import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const srcDir = new URL("./", import.meta.url);
// Copied from packages/live/src/index.test.ts; keep the two in step.
// `from "x"`, a bare `import "x"` and a dynamic `import("x")`.
const importPattern = /(?:\bfrom|\bimport)\s*\(?\s*"([^"]+)"/g;

// Every specifier imported by index.ts and the files it reaches, keyed by file.
const reachableImports = (entry: string): Map<string, string[]> => {
	const seen = new Map<string, string[]>();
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

describe("the main entry", () => {
	// The web framework and the UI are @n8io/baseline-authn-server's and @n8io/baseline-authn-client's.
	it("reaches no file that imports hono, react, react-router or a logger", () => {
		const imports = reachableImports("./index.ts");
		const frameworkImports = [...imports].flatMap(([file, specifiers]) =>
			specifiers
				.filter((specifier) =>
					/^(?:hono|react|react-router|@n8io\/baseline-logger)(?:\/|$)/.test(
						specifier,
					),
				)
				.map((specifier) => `${file} imports ${specifier}`),
		);

		expect(imports.size).toBeGreaterThan(5);
		expect(frameworkImports).toStrictEqual([]);
	});
});

describe("the testing entry", () => {
	it("reaches the helpers and authn itself, and no test server", () => {
		const imports = reachableImports("./testing.ts");

		expect([...imports.keys()].sort()).toStrictEqual([
			"./actor-schema.ts",
			"./actor.ts",
			"./authn-cookie.ts",
			"./authn-memory-issuer.ts",
			"./authn-oidc-issuer.ts",
			"./authn-secret-key.ts",
			"./authn-state.ts",
			"./authn-test-bearer.ts",
			"./authn-test-oidc-provider.ts",
			"./authn-test-sign-in.ts",
			"./authn-test-token.ts",
			"./authn-types.ts",
			"./authn-verify.ts",
			"./authn.ts",
			"./testing.ts",
		]);
	});
});
