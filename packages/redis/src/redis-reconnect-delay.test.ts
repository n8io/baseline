import { describe, expect, it } from "vitest";
import { redisReconnectDelay } from "./redis-reconnect-delay.ts";

describe("redisReconnectDelay", () => {
	it("draws the wait uniformly from zero up to a doubling cap (full jitter)", () => {
		expect(redisReconnectDelay({ random: () => 0, retries: 3 })).toBe(0);
		expect(redisReconnectDelay({ random: () => 0.5, retries: 0 })).toBe(50);
		expect(redisReconnectDelay({ random: () => 0.5, retries: 3 })).toBe(400);
	});

	it("never waits more than two seconds", () => {
		expect(redisReconnectDelay({ random: () => 0.999, retries: 50 })).toBe(
			1998,
		);
	});
});
