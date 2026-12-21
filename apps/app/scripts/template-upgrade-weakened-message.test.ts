import { describe, expect, it } from "vitest";
import { templateUpgradeWeakenedMessage } from "./template-upgrade-weakened-message.ts";
import { testsWeakenedCheck } from "./tests-weakened-check.ts";

// Reads and runs no file of the app, only its imports.

describe("templateUpgradeWeakenedMessage", () => {
	const message = templateUpgradeWeakenedMessage({
		release: "30.2.5",
		weakened: [
			{ from: 15, path: "test/integration/blocked-keys.test.ts", to: 14 },
			{ from: 2, path: "src/gone.test.ts", to: undefined },
		],
	});

	it("gives a Removed tests section with each file and the reason", () => {
		expect(message).toContain(
			"## Removed tests\n\n- test/integration/blocked-keys.test.ts: Template release 30.2.5 changed its expect( calls from 15 to 14\n- src/gone.test.ts: Template release 30.2.5 deleted it",
		);
	});

	it("is a section tests-weakened accepts as naming those files", () => {
		const section = message.slice(message.indexOf("## Removed tests"));

		expect(
			testsWeakenedCheck({
				body: section,
				files: [
					{
						baseExpects: 15,
						headExpects: 14,
						path: "test/integration/blocked-keys.test.ts",
					},
					{ baseExpects: 2, headExpects: undefined, path: "src/gone.test.ts" },
				],
			}),
		).toEqual([]);
	});
});
