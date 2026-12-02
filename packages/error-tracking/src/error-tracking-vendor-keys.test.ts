import { describe, expect, it } from "vitest";
import { errorTrackingVendorKeys } from "./error-tracking-vendor-keys.ts";

describe("errorTrackingVendorKeys", () => {
	it("lists the allowed keys", () => {
		expect(errorTrackingVendorKeys).toEqual(["dist", "release", "sampleRate"]);
	});
});
