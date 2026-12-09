import { describe, expect, it } from "vitest";
import { featureFlagsBrowserFliptOrigins } from "./feature-flags-browser-flipt-origins.ts";

describe("featureFlagsBrowserFliptOrigins", () => {
	it("names the origin of the url, without its path", () => {
		expect(
			featureFlagsBrowserFliptOrigins({
				url: "https://flags.example.com:8443/flipt",
			}),
		).toEqual(["https://flags.example.com:8443"]);
	});

	it("keeps an http origin", () => {
		expect(
			featureFlagsBrowserFliptOrigins({ url: "http://localhost:8080" }),
		).toEqual(["http://localhost:8080"]);
	});

	it.each([
		"/flags",
		"flags",
		"ftp://files.example.com",
		"file:///tmp/flags",
		"",
	])(
		"names no origin for %j: the page's own origin needs none, and the browser cannot use the rest",
		(url) => {
			expect(featureFlagsBrowserFliptOrigins({ url })).toEqual([]);
		},
	);
});
