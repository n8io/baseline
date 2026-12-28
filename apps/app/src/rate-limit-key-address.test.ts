import { describe, expect, it } from "vitest";
import { rateLimitKeyAddress } from "./rate-limit-key-address.ts";

describe("rateLimitKeyAddress", () => {
	it("keys an IPv6 address by its /64, so one client's addresses share one budget", () => {
		expect(rateLimitKeyAddress("2001:db8:1:2::1")).toBe(
			rateLimitKeyAddress("2001:db8:1:2:ffff:ffff:ffff:9"),
		);
		expect(rateLimitKeyAddress("2001:db8:1:2::1")).not.toBe(
			rateLimitKeyAddress("2001:db8:1:3::1"),
		);
	});

	it("keys an IPv4-mapped IPv6 address the same as its IPv4 form", () => {
		expect(rateLimitKeyAddress("::ffff:1.2.3.4")).toBe("1.2.3.4");
		expect(rateLimitKeyAddress("::ffff:1.2.3.4")).toBe(
			rateLimitKeyAddress("1.2.3.4"),
		);
	});

	it("keeps an IPv4 address and a non-IP fallback as they are", () => {
		expect(rateLimitKeyAddress("9.9.9.9")).toBe("9.9.9.9");
		expect(rateLimitKeyAddress("unknown")).toBe("unknown");
	});
});
