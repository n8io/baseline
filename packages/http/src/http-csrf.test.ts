import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { httpCsrfCreate, httpErrorHandle } from "./index.ts";

const appCreate = () => {
	const app = new Hono();
	app.onError(httpErrorHandle);
	app.use(httpCsrfCreate({ origin: "https://app.example" }));
	app.post("/action", (c) => c.text("done"));
	return app;
};

const formPost = (headers: Record<string, string>) =>
	appCreate().request("http://app.example/action", {
		body: new URLSearchParams({ name: "x" }),
		headers,
		method: "POST",
	});

describe("httpCsrfCreate", () => {
	it("answers a cross-site form post with a 403 problem", async () => {
		const res = await formPost({ origin: "https://evil.example" });

		expect(res.status).toBe(403);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await res.json()).toEqual({
			code: "Forbidden",
			status: 403,
			title: "Forbidden",
			type: "about:blank",
		});
	});

	it("refuses a form post with neither Origin nor Sec-Fetch-Site", async () => {
		expect((await formPost({})).status).toBe(403);
	});

	it("refuses a same-site sibling", async () => {
		const res = await formPost({
			origin: "https://other.app.example",
			"sec-fetch-site": "same-site",
		});
		expect(res.status).toBe(403);
	});

	it("passes a same-origin form post by Origin or by Sec-Fetch-Site", async () => {
		expect((await formPost({ origin: "https://app.example" })).status).toBe(
			200,
		);
		expect((await formPost({ "sec-fetch-site": "same-origin" })).status).toBe(
			200,
		);
	});

	it("checks the configured origin, not the request's Host or x-forwarded-proto", async () => {
		const spoofed = {
			origin: "http://app.example",
			"x-forwarded-proto": "http",
		};
		expect((await formPost(spoofed)).status).toBe(403);
		const evil = await appCreate().request("https://evil.example/action", {
			body: new URLSearchParams({ name: "x" }),
			headers: { origin: "https://evil.example", "x-forwarded-proto": "https" },
			method: "POST",
		});
		expect(evil.status).toBe(403);
	});

	it.each([
		"app.example",
		"ftp://app.example",
		"https://app.example/path",
		"https://app.example/",
	])("refuses the origin %s", (origin) => {
		expect(() => httpCsrfCreate({ origin })).toThrow(TypeError);
	});

	it("leaves JSON posts and safe methods alone", async () => {
		const app = appCreate();
		app.get("/page", (c) => c.text("page"));
		const json = await app.request("http://app.example/action", {
			body: "{}",
			headers: {
				"content-type": "application/json",
				origin: "https://evil.example",
			},
			method: "POST",
		});
		const get = await app.request("http://app.example/page", {
			headers: { origin: "https://evil.example" },
		});

		expect(json.status).toBe(200);
		expect(get.status).toBe(200);
	});
});
