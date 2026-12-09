import { describe, expect, it } from "vitest";
import { siteRedirectPageCreate } from "./site-redirect-page.ts";
import { siteVersionsCreate } from "./site-versions.ts";

describe("siteVersionsCreate", () => {
	it("lists the majors newest first, once each, and ignores other folders", () => {
		expect(
			siteVersionsCreate({
				existing: ["v9", "latest", "v27", "v28"],
				release: "v28",
			}),
		).toEqual({
			latest: "v28",
			versions: ["v28", "v27", "v9"],
		});
	});

	it("keeps a newer major as latest when an older one is republished", () => {
		expect(
			siteVersionsCreate({ existing: ["v28"], release: "v27" }).latest,
		).toBe("v28");
	});
});

describe("siteRedirectPageCreate", () => {
	it("redirects to the target by refresh and link", () => {
		const page = siteRedirectPageCreate("latest/");

		expect(page).toContain('content="0; url=latest/"');
		expect(page).toContain('<a href="latest/">');
	});
});
