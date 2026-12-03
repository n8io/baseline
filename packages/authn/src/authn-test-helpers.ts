import type { Actor, AuthnClaims, AuthnOptions } from "./index.ts";

// Copied to packages/authn-server/src/authn-server-test-helpers.ts (the secret, the claims mapping and the
// memory options); keep the two in step. test/copies-in-step.test.ts fails when they drift.

export const authnTestOrigin: string = "https://app.test";
export const authnTestSecret: string = Buffer.alloc(32, 7).toString(
	"base64url",
);

// The Template's default mapping: `sub`, space-separated `scope`, `gty` for machines.
const authnTestActorFromClaims = (claims: AuthnClaims): Actor => ({
	id: String(claims["sub"]),
	kind: claims["gty"] === "client-credentials" ? "client" : "user",
	scopes:
		typeof claims["scope"] === "string" && claims["scope"] !== ""
			? claims["scope"].split(" ")
			: [],
});

export const authnTestMemoryOptions: AuthnOptions = {
	actorFromClaims: authnTestActorFromClaims,
	audience: "dev",
	clientId: "dev",
	clientSecret: "dev",
	issuerUrl: "memory://",
	memoryClients: [{ id: "feed", scopes: ["foo:read", "foo:update"] }],
	memoryUsers: [
		{ id: "dev-user", name: "Dev user", scopes: [] },
		{
			id: "dev-admin",
			name: "Dev admin",
			scopes: ["foo:delete", "foo:update"],
		},
	],
	memoryIssuerAllowed: true,
	origin: "https://app.test",
	secret: authnTestSecret,
};
