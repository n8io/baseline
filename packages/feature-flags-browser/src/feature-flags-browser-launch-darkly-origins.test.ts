import { describe, expect, it } from "vitest";
import { featureFlagsBrowserLaunchDarklyOrigins } from "./feature-flags-browser-launch-darkly-origins.ts";

describe("featureFlagsBrowserLaunchDarklyOrigins", () => {
	it("names the three LaunchDarkly endpoints by default", () => {
		expect(featureFlagsBrowserLaunchDarklyOrigins()).toEqual([
			"https://clientsdk.launchdarkly.com",
			"https://clientstream.launchdarkly.com",
			"https://events.launchdarkly.com",
		]);
	});

	it("follows the vendor's own endpoints, keeping the rest", () => {
		expect(
			featureFlagsBrowserLaunchDarklyOrigins({
				vendor: { streamUri: "https://relay.example.com:8030/stream" },
			}),
		).toEqual([
			"https://clientsdk.launchdarkly.com",
			"https://relay.example.com:8030",
			"https://events.launchdarkly.com",
		]);
	});

	it("lists a relay that serves all three once", () => {
		const relay = "https://relay.example.com";
		expect(
			featureFlagsBrowserLaunchDarklyOrigins({
				vendor: { baseUri: relay, eventsUri: relay, streamUri: relay },
			}),
		).toEqual([relay]);
	});

	it("keeps an http origin, and leaves out a scheme that is not http or https", () => {
		expect(
			featureFlagsBrowserLaunchDarklyOrigins({
				vendor: {
					baseUri: "http://localhost:8030/base",
					eventsUri: "ftp://files.example.com",
					streamUri: "file:///tmp/stream",
				},
			}),
		).toEqual(["http://localhost:8030"]);
	});

	it("leaves out an option that is not an http(s) URL, such as a bare host:port", () => {
		expect(
			featureFlagsBrowserLaunchDarklyOrigins({
				vendor: { baseUri: "nope", eventsUri: "localhost:8030" },
			}),
		).toEqual(["https://clientstream.launchdarkly.com"]);
	});
});
