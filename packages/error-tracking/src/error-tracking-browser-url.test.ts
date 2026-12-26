import { describe, expect, it } from "vitest";
import { errorTrackingBrowserUrlClean } from "./error-tracking-browser-url.ts";

describe("errorTrackingBrowserUrlClean", () => {
	it.each([
		["https://app.example/lessons", "https://app.example/lessons"],
		[
			"https://app.example/lessons/lesson_01h2x/edit?q=Bob#top",
			"https://app.example/lessons/:id/edit",
		],
		["https://bob:secret@app.example/", "https://app.example/"],
		["/invites/Zk3f9Q?from=mail", "/invites/:id"],
		["/api/v1/lessons", "/api/v1/lessons"],
		["/people/bob%40example.com", "/people/:id"],
		["/", "/"],
		[
			"https://app.example/assets/root-Bx_12.js",
			"https://app.example/assets/root-Bx_12.js",
		],
		["/assets/nested/Bob", "/assets/nested/:id"],
		["/people/Bob/assets/a.js", "/people/:id/assets/:id"],
		["/api/v12/lessons", "/api/v12/lessons"],
		["chrome-extension://abcdef/content.js?u=Bob", "chrome-extension://abcdef"],
	])("reads %s as %s", (value, cleaned) => {
		expect(errorTrackingBrowserUrlClean(value)).toBe(cleaned);
	});

	it.each([
		"data:text/html,Bob",
		"about:blank",
		"http://[",
		undefined,
		null,
		7,
		{ href: "/lessons" },
	])("reads %o as no URL", (value) => {
		expect(errorTrackingBrowserUrlClean(value)).toBeUndefined();
	});
});
