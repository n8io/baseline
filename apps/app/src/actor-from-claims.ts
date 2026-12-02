import type { Actor, AuthnClaims } from "@n8io/baseline-authn";

const scopesFromClaim = (value: unknown): string[] => {
	if (typeof value === "string") return value.split(" ").filter(Boolean);
	if (Array.isArray(value)) {
		return value.filter((scope): scope is string => typeof scope === "string");
	}
	return [];
};

/**
 * Maps the access token's claims to the Actor; pure, and a throw means "not an actor".
 * The default reads `sub`, space-separated `scope`, and marks machine tokens as clients:
 * `gty: "client-credentials"` (Auth0, the memory issuer) or a `sub` equal to the token's client.
 * Other providers:
 * - Entra: `oid` for the id, `scp` (users) or `roles` (apps) for scopes, `idtyp: "app"` for clients.
 * - Okta: `scp` is an array; client tokens have `sub` equal to `cid`.
 * - Keycloak: `scope` as here; client tokens have `azp` and a `service-account-` username.
 * - Cognito: `scope` as here; client tokens have `sub` equal to `client_id` and no `username`.
 * - Zitadel: `scope` as here; client tokens have `sub` equal to `client_id`.
 */
export const actorFromClaims = (claims: AuthnClaims): Actor => {
	const { sub } = claims;
	if (typeof sub !== "string" || sub === "") {
		throw new TypeError("The token has no sub claim");
	}
	const client = claims["client_id"] ?? claims["azp"];
	const machine = claims["gty"] === "client-credentials" || sub === client;
	return {
		id: sub,
		kind: machine ? "client" : "user",
		scopes: scopesFromClaim(claims["scope"]),
	};
};
