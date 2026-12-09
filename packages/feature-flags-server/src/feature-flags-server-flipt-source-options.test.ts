import { describe, expect, it } from "vitest";
import { featureFlagsServerFliptSourceOptionsCreate } from "./feature-flags-server-flipt-source-options.ts";

describe("featureFlagsServerFliptSourceOptionsCreate", () => {
	it("streams in the default namespace and environment for the actor kind, with no token, retrying every 5 seconds", () => {
		expect(
			featureFlagsServerFliptSourceOptionsCreate({ url: "http://flipt:8080" }),
		).toEqual({
			clientOptions: {
				environment: "default",
				fetchMode: "streaming",
				namespace: "default",
				url: "http://flipt:8080",
			},
			entityKind: "actor",
			retryMs: 5000,
		});
	});

	it("takes what it is given, and passes the token and the vendor's options on", () => {
		expect(
			featureFlagsServerFliptSourceOptionsCreate({
				clientToken: "secret",
				entityKind: "customer",
				environment: "prod",
				namespace: "web",
				retryMs: 20,
				url: "http://flipt:8080",
				vendor: { requestTimeout: 3 },
			}),
		).toEqual({
			clientOptions: {
				authentication: { clientToken: "secret" },
				environment: "prod",
				fetchMode: "streaming",
				namespace: "web",
				requestTimeout: 3,
				url: "http://flipt:8080",
			},
			entityKind: "customer",
			retryMs: 20,
		});
	});
});
