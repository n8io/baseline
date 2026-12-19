import { describe, expect, it } from "vitest";
import { integrationSuite } from "./integration-suite.ts";

const suite = integrationSuite();
const page = suite.page;

describe("server-rendered foo pages on the production build", () => {
	it("renders the list page and its create form as HTML", async () => {
		const res = await page("/foos");

		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toMatch(/^text\/html/);
		const html = await res.text();
		expect(html).toMatch(/<h1[^>]*>Foos<\/h1>/);
		expect(html).toMatch(/<form[^>]*action="\/foos"[^>]*method="post"/);
		expect(html).toContain('name="name"');
	});

	it("creates a foo from a plain form post and renders it on both pages", async () => {
		const created = await fetch(new URL("/foos", suite.server().url).href, {
			body: new URLSearchParams({ name: "Rendered on the server" }),
			headers: { cookie: suite.session().cookie, origin: suite.server().url },
			method: "POST",
			redirect: "manual",
		});

		expect(created.status).toBe(302);
		const location = created.headers.get("location") ?? "";
		expect(location).toMatch(/^\/foos\/foo_[0-9a-z]{26}$/);
		const detail = await page(location);
		expect(detail.status).toBe(200);
		expect(await detail.text()).toContain("Rendered on the server");
		expect(await (await page("/foos")).text()).toContain(
			"Rendered on the server",
		);
	});

	it("refuses a cross-site form post to the create action and creates nothing", async () => {
		const name = "Posted from another site";
		const res = await fetch(new URL("/foos", suite.server().url).href, {
			body: new URLSearchParams({ name }),
			headers: {
				cookie: suite.session().cookie,
				origin: "https://evil.example",
			},
			method: "POST",
			redirect: "manual",
		});

		expect(res.status).toBe(403);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await (await page("/foos")).text()).not.toContain(name);
	});

	it("redirects a signed-out page load to sign-in", async () => {
		const res = await fetch(new URL("/foos", suite.server().url).href, {
			redirect: "manual",
		});

		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe("/auth/sign-in?returnTo=%2Ffoos");
	});
});
