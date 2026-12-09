import { describe, expect, it } from "vitest";
import * as adapter from "./adapter.ts";
import * as adapterFlipt from "./adapter-flipt.ts";

describe("adapter-flipt", () => {
	it("holds the Flipt helpers", () => {
		expect(Object.keys(adapterFlipt).sort()).toEqual([
			"featureFlagsFliptContext",
			"featureFlagsFliptContextEntityIdAnonymous",
			"featureFlagsFliptRead",
		]);
	});

	it("keeps the neutral adapter entry free of any vendor's name", () => {
		expect(Object.keys(adapter).filter((name) => /flipt/i.test(name))).toEqual(
			[],
		);
	});
});
