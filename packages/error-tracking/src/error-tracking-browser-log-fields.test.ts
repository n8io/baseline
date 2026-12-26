import { describe, expect, it } from "vitest";
import { errorTrackingBrowserLogFields } from "./error-tracking-browser-log-fields.ts";

describe("errorTrackingBrowserLogFields", () => {
	it("names the caught error, with the frame that threw first", () => {
		expect(
			errorTrackingBrowserLogFields({
				exception: {
					values: [
						{ type: "SyntaxError" },
						{
							stacktrace: {
								frames: [
									{ colno: 2, filename: "/assets/a.js", lineno: 1 },
									{
										colno: 4,
										filename: "/assets/b.js",
										function: "onClick",
										lineno: 3,
									},
								],
							},
							type: "RangeError",
						},
					],
				},
				request: {
					headers: { "User-Agent": "Firefox/140" },
					url: "/lessons/:id",
				},
			}),
		).toEqual({
			"exception.stacktrace": [
				"RangeError",
				"    at onClick (/assets/b.js:3:4)",
				"    at <anonymous> (/assets/a.js:1:2)",
			].join("\n"),
			"exception.type": "RangeError",
			"url.path": "/lessons/:id",
			"user_agent.original": "Firefox/140",
		});
	});

	it("names a whole address as one", () => {
		const url = "https://app.example/lessons";
		expect(errorTrackingBrowserLogFields({ request: { url } })).toMatchObject({
			"url.full": url,
		});
	});

	it("leaves out what a report does not say", () => {
		expect(
			errorTrackingBrowserLogFields({
				exception: { values: [{ stacktrace: { frames: [{}] } }] },
			}),
		).toEqual({
			"exception.stacktrace": "Error\n    at <anonymous> (<unknown>:0:0)",
			"exception.type": "Error",
		});
	});
});
