import { describe, expect, it } from "vitest";
import { sharedPromiseIgnoreFailure } from "./shared-promise.ts";

describe("sharedPromiseIgnoreFailure", () => {
	it("resolves to the value when the promise resolves", async () => {
		const value = await sharedPromiseIgnoreFailure({
			promise: Promise.resolve(7),
			reason: "a test of the value",
		});

		expect(value).toBe(7);
	});

	it("resolves to undefined when the promise rejects", async () => {
		const value = await sharedPromiseIgnoreFailure({
			promise: Promise.reject(new Error("boom")),
			reason: "a test of the failure",
		});

		expect(value).toBeUndefined();
	});

	it("refuses an empty reason", () => {
		expect(() =>
			sharedPromiseIgnoreFailure({ promise: Promise.resolve(), reason: "" }),
		).toThrow(/sharedPromiseIgnoreFailure: reason must say why/);
	});

	it("refuses a reason of only spaces", () => {
		expect(() =>
			sharedPromiseIgnoreFailure({ promise: Promise.resolve(), reason: "  " }),
		).toThrow(TypeError);
	});
});
