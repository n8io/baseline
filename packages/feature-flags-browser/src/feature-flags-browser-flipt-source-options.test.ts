import { describe, expect, it } from "vitest";
import { featureFlagsBrowserFliptSourceOptionsCreate } from "./feature-flags-browser-flipt-source-options.ts";

describe("featureFlagsBrowserFliptSourceOptionsCreate", () => {
	it("streams in the default namespace and environment for the actor kind, retrying every 5 seconds", () => {
		expect(
			featureFlagsBrowserFliptSourceOptionsCreate({ url: "/flags" }),
		).toEqual({
			clientOptions: {
				environment: "default",
				fetchMode: "streaming",
				namespace: "default",
				url: "/flags",
			},
			entityKind: "actor",
			retryMs: 5000,
		});
	});

	it("takes what it is given, and passes the vendor's options on", () => {
		expect(
			featureFlagsBrowserFliptSourceOptionsCreate({
				entityKind: "customer",
				environment: "prod",
				namespace: "web",
				retryMs: 20,
				url: "/flags",
				vendor: { requestTimeout: 3 },
			}),
		).toEqual({
			clientOptions: {
				environment: "prod",
				fetchMode: "streaming",
				namespace: "web",
				requestTimeout: 3,
				url: "/flags",
			},
			entityKind: "customer",
			retryMs: 20,
		});
	});
});
