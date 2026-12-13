import { describe, expect, it } from "vitest";
import { entryImportsReach } from "../../../test/entry-imports-reach.ts";

const srcDir = new URL("./", import.meta.url);
const reachableImports = (entry: string) => entryImportsReach(srcDir, entry);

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
			"./authn-create.ts",
			"./authn-error-is-token.ts",
			"./authn-from-state.ts",
			"./authn-jwks.ts",
			"./authn-memory-issuer.ts",
			"./authn-oidc-issuer.ts",
			"./authn-secret-key.ts",
			"./authn-state.ts",
			"./authn-states.ts",
			"./authn-test-bearer.ts",
			"./authn-test-oidc-provider.ts",
			"./authn-test-sign-in.ts",
			"./authn-test-token.ts",
			"./authn-types.ts",
			"./authn-verify.ts",
			"./memory-algorithm.ts",
			"./memory-issuer-url.ts",
			"./testing.ts",
		]);
	});
});
