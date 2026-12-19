import { describe, expect, it } from "vitest";
import { siteRedirectPageCreate } from "./site-redirect-page.ts";

describe("siteRedirectPageCreate", () => {
	it("sends a visitor to the target", () => {
		expect(siteRedirectPageCreate("latest/")).toContain('url=latest/"');
	});

	it("keeps a quote in the target from leaving the attribute", () => {
		const html = siteRedirectPageCreate('x"><script>alert(1)</script>');
		expect(html).not.toContain("<script>");
		expect(html).toContain("&quot;&gt;&lt;script&gt;");
	});
});
