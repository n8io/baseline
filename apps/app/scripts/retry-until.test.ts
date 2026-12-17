import { describe, expect, it } from "vitest";
import { retryUntil } from "./retry-until.ts";

describe("retryUntil", () => {
	it("returns the first value an attempt is done with, without waiting", async () => {
		const waits: number[] = [];
		const result = await retryUntil({
			attempt: async () => ({ done: true, value: "ready" }),
			baseMs: 1_000,
			onWait: ({ delayMs }) => waits.push(delayMs),
			timeoutMs: 5_000,
		});

		expect(result).toEqual({ attempts: 1, ok: true, value: "ready" });
		expect(waits).toEqual([]);
	});

	it("doubles the wait up to maxMs", async () => {
		const waits: number[] = [];
		const result = await retryUntil({
			attempt: async ({ attempt }) =>
				attempt === 6 ? { done: true, value: attempt } : { done: false },
			baseMs: 1,
			maxMs: 4,
			onWait: ({ delayMs }) => waits.push(delayMs),
			random: () => 1,
			timeoutMs: 5_000,
		});

		expect(result).toEqual({ attempts: 6, ok: true, value: 6 });
		expect(waits).toEqual([1, 2, 4, 4, 4]);
	});

	it("takes half to all of each wait, by the jitter", async () => {
		const waits: number[] = [];
		await retryUntil({
			attempt: async ({ attempt }) =>
				attempt === 3 ? { done: true, value: null } : { done: false },
			baseMs: 2,
			onWait: ({ delayMs }) => waits.push(delayMs),
			random: () => 0,
			timeoutMs: 5_000,
		});

		expect(waits).toEqual([1, 2]);
	});

	it("gives up when the next wait would pass the deadline", async () => {
		const result = await retryUntil({
			attempt: async () => ({ done: false }),
			baseMs: 10,
			random: () => 1,
			timeoutMs: 25,
		});

		expect(result.ok).toBe(false);
		expect(result.attempts).toBeGreaterThan(1);
	});

	it("gives up after attemptsMax attempts", async () => {
		let calls = 0;
		const result = await retryUntil({
			attempt: async () => {
				calls++;
				return { done: false };
			},
			attemptsMax: 3,
			baseMs: 1,
			timeoutMs: 5_000,
		});

		expect(result).toEqual({ attempts: 3, ok: false });
		expect(calls).toBe(3);
	});

	it("hands each attempt an AbortSignal that aborts at the deadline", async () => {
		const result = await retryUntil({
			attempt: async ({ signal }) => {
				await new Promise((done) => signal.addEventListener("abort", done));
				return { done: false };
			},
			baseMs: 1,
			timeoutMs: 20,
		});

		expect(result.ok).toBe(false);
		expect(result.attempts).toBe(1);
	});

	it("stops when the caller's AbortSignal aborts during a wait", async () => {
		const controller = new AbortController();
		const result = await retryUntil({
			attempt: async ({ attempt }) => {
				if (attempt === 2) controller.abort();
				return { done: false };
			},
			baseMs: 1,
			signal: controller.signal,
			timeoutMs: 5_000,
		});

		expect(result).toEqual({ attempts: 2, ok: false });
	});

	it("takes a fractional deadline, as a remainder of another one is", async () => {
		const result = await retryUntil({
			attempt: async () => ({ done: true, value: 1 }),
			timeoutMs: 299_999.98,
		});

		expect(result.ok).toBe(true);
	});
});
