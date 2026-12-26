import { describe, expect, it } from "vitest";
import { timeZoneSchema } from "./time-zone-schema.ts";

describe("timeZoneSchema", () => {
	it.each(["America/New_York", "Asia/Kolkata", "UTC"])(
		"accepts the IANA time zone %s",
		(value) => {
			expect(timeZoneSchema.safeParse(value).success).toBe(true);
		},
	);

	it.each(["America/Springfield", "", "Asia/Kolkata\0", "+05:00", "-0800"])(
		"refuses %j without throwing",
		(value) => {
			expect(timeZoneSchema.safeParse(value).success).toBe(false);
		},
	);
});
