import { describe, expect, it } from "vitest";
import * as authnHelpers from "../packages/authn/src/authn-test-helpers.ts";
import * as authnServerHelpers from "../packages/authn-server/src/authn-server-test-helpers.ts";
import { sourcesRead } from "./sources-read.ts";

// A file that says "keep the two in step" is a deliberate copy. Each one needs a test that fails when
// the copies drift, so a new copy has to be named here with that test. Prefer sharing the code: the
// copies below exist because sharing would add a Package dependency or a public export.
const copiesWithDriftTests: Readonly<Record<string, string>> = {
	"packages/authn-server/src/authn-server-test-helpers.ts":
		"test/copies-in-step.test.ts",
	"packages/authn/src/authn-test-helpers.ts": "test/copies-in-step.test.ts",
	"packages/feature-flags-browser/src/feature-flags-browser-flipt-context.ts":
		"test/feature-flag-flipt-copies.test.ts",
	"packages/feature-flags-browser/src/feature-flags-browser-flipt-read.ts":
		"test/feature-flag-flipt-copies.test.ts",
	"packages/feature-flags-server/src/feature-flags-server-evaluation.ts":
		"test/feature-flag-copies.test.ts",
	"packages/feature-flags-server/src/feature-flags-server-flipt-context.ts":
		"test/feature-flag-flipt-copies.test.ts",
	"packages/feature-flags-server/src/feature-flags-server-flipt-read.ts":
		"test/feature-flag-flipt-copies.test.ts",
	"packages/telemetry/src/telemetry-feature-flag.ts":
		"test/feature-flag-copies.test.ts",
};

describe("copies kept in step", () => {
	it("names every copy with the test that keeps it in step", () => {
		const copies = sourcesRead(["apps", "packages", "scripts", "test"])
			.filter(({ source }) => /keep the two in step/.test(source))
			.map(({ path }) => path)
			.filter((path) => !Object.values(copiesWithDriftTests).includes(path))
			.sort();

		expect(copies).toStrictEqual(Object.keys(copiesWithDriftTests).sort());
	});

	// authn-server's tests cannot import authn's test helpers without a new public export.
	it("keeps authn-server's test secret, origin and memory options equal to authn's", () => {
		const { actorFromClaims, ...options } = authnHelpers.authnTestMemoryOptions;
		const { actorFromClaims: serverActorFromClaims, ...serverOptions } =
			authnServerHelpers.authnServerTestMemoryOptions;

		expect(authnServerHelpers.authnServerTestSecret).toBe(
			authnHelpers.authnTestSecret,
		);
		expect(authnServerHelpers.authnServerTestOrigin).toBe(
			authnHelpers.authnTestOrigin,
		);
		expect(serverOptions).toStrictEqual(options);
		for (const claims of [
			{ scope: "foo:read foo:update", sub: "u1" },
			{ gty: "client-credentials", scope: "", sub: "c1" },
			{ sub: "u2" },
		]) {
			expect(serverActorFromClaims?.(claims)).toStrictEqual(
				actorFromClaims?.(claims),
			);
		}
	});
});
