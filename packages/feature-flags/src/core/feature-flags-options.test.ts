import { describe, expect, it } from "vitest";
import {
	featureFlagsOptionsDomainCreate,
	featureFlagsOptionsStringRequire,
	featureFlagsOptionsTimeoutMsResolve,
} from "./feature-flags-options.ts";

describe("featureFlagsOptionsTimeoutMsResolve", () => {
	it("defaults to 2000 when left out", () => {
		expect(
			featureFlagsOptionsTimeoutMsResolve({
				factory: "f",
				readyTimeoutMs: undefined,
			}),
		).toBe(2000);
		expect(
			featureFlagsOptionsTimeoutMsResolve({
				factory: "f",
				readyTimeoutMs: null,
			}),
		).toBe(2000);
	});

	it("passes a whole number of milliseconds through", () => {
		expect(
			featureFlagsOptionsTimeoutMsResolve({ factory: "f", readyTimeoutMs: 1 }),
		).toBe(1);
		expect(
			featureFlagsOptionsTimeoutMsResolve({
				factory: "f",
				readyTimeoutMs: 2_147_483_647,
			}),
		).toBe(2_147_483_647);
	});

	it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648])(
		"throws a TypeError on %s",
		(value) => {
			expect(() =>
				featureFlagsOptionsTimeoutMsResolve({
					factory: "f",
					readyTimeoutMs: value,
				}),
			).toThrow(TypeError);
		},
	);
});

describe("featureFlagsOptionsStringRequire", () => {
	it("throws a TypeError naming the option on an empty or blank string", () => {
		expect(() =>
			featureFlagsOptionsStringRequire({
				factory: "f",
				name: "sdkKey",
				value: "",
			}),
		).toThrow(new TypeError("f: sdkKey must be a non-empty string"));
		expect(() =>
			featureFlagsOptionsStringRequire({
				factory: "f",
				name: "sdkKey",
				value: " ",
			}),
		).toThrow(TypeError);
	});

	it("throws the same TypeError for a value that is not a string", () => {
		expect(() =>
			featureFlagsOptionsStringRequire({
				factory: "f",
				name: "sdkKey",
				value: 5,
			}),
		).toThrow(new TypeError("f: sdkKey must be a non-empty string"));
	});

	it("accepts a string", () => {
		expect(() =>
			featureFlagsOptionsStringRequire({
				factory: "f",
				name: "sdkKey",
				value: "sdk-1",
			}),
		).not.toThrow();
	});
});

describe("featureFlagsOptionsDomainCreate", () => {
	it("names a different domain each time", () => {
		expect(featureFlagsOptionsDomainCreate()).not.toBe(
			featureFlagsOptionsDomainCreate(),
		);
	});

	it("names it feature-flags, a time, a count that goes up by one, and a random word", () => {
		const parts = (name: string) => name.split("-");
		const first = parts(featureFlagsOptionsDomainCreate());
		const second = parts(featureFlagsOptionsDomainCreate());
		expect(first).toHaveLength(5);
		expect(first.slice(0, 2)).toEqual(["feature", "flags"]);
		expect(first[4]).toMatch(/^[0-9a-z]+$/);
		expect(Number.parseInt(second[3] ?? "", 36)).toBe(
			Number.parseInt(first[3] ?? "", 36) + 1,
		);
	});
});
