import { describe, expect, it } from "vitest";
import { featureFlagsServerLoggerDefault } from "./feature-flags-server-logger-default.ts";

describe("feature-flags logger default", () => {
	it("returns one working logger on every call", () => {
		const first = featureFlagsServerLoggerDefault();

		expect(first.info).toBeTypeOf("function");
		expect(featureFlagsServerLoggerDefault()).toBe(first);
	});
});
