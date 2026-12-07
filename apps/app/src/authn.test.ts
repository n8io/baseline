import { describe, expect, it } from "vitest";
import {
	authnMemoryClientsCreate,
	authnMemoryUsersCreate,
	authnProviderOptionsCreate,
} from "./authn.ts";

describe("authnProviderOptionsCreate", () => {
	it("maps the AUTHN_* values and APP_URL", () => {
		expect(
			authnProviderOptionsCreate({
				APP_URL: "https://app.example.com",
				AUTHN_AUDIENCE: "api",
				AUTHN_CLIENT_ID: "web",
				AUTHN_CLIENT_SECRET: "shh",
				AUTHN_ISSUER_URL: "https://issuer.example.com",
				AUTHN_SECRET: "key",
			}),
		).toEqual({
			audience: "api",
			audienceClaim: "aud",
			authorizeParams: {},
			clientId: "web",
			clientSecret: "shh",
			issuerUrl: "https://issuer.example.com",
			origin: "https://app.example.com",
			secret: "key",
		});
	});
});

describe("the dev users and client", () => {
	it("gives the admin and the client every scope and the user none", () => {
		const scopes = ["bar:read", "bar:update"];

		expect(authnMemoryUsersCreate(scopes)).toEqual([
			{ id: "dev-user", name: "Dev user", scopes: [] },
			{ id: "dev-admin", name: "Dev admin", scopes },
		]);
		expect(authnMemoryClientsCreate(scopes)).toEqual([
			{ id: "dev-client", scopes },
		]);
	});
});
