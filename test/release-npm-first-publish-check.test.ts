import { describe, expect, it } from "vitest";
import {
	releaseNpmFirstPublishCheckIsOnNpm,
	releaseNpmFirstPublishCheckMessage,
	releaseNpmFirstPublishCheckMissing,
} from "../scripts/release-npm-first-publish-check.ts";

describe("release-npm-first-publish-check", () => {
	it("lists the Packages npm does not have", async () => {
		const missing = await releaseNpmFirstPublishCheckMissing({
			exists: async (name) => name !== "@n8io/baseline-new",
			names: ["@n8io/baseline-cache", "@n8io/baseline-new"],
		});
		expect(missing).toEqual(["@n8io/baseline-new"]);
	});

	it("lists none when every Package exists", async () => {
		expect(
			await releaseNpmFirstPublishCheckMissing({
				exists: async () => true,
				names: ["@n8io/baseline-cache"],
			}),
		).toEqual([]);
	});

	it("names the Package and where the steps are", () => {
		expect(
			releaseNpmFirstPublishCheckMessage(["@n8io/baseline-new"]),
		).toContain("@n8io/baseline-new not on npmjs yet");
		expect(
			releaseNpmFirstPublishCheckMessage(["@n8io/baseline-new"]),
		).toContain("docs/agents/release.md");
	});

	it("counts only a 404 as missing and fails on a registry error", () => {
		expect(releaseNpmFirstPublishCheckIsOnNpm(200)).toBe(true);
		expect(releaseNpmFirstPublishCheckIsOnNpm(404)).toBe(false);
		expect(() => releaseNpmFirstPublishCheckIsOnNpm(503)).toThrow("503");
	});
});
