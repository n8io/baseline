import { randomBytes } from "node:crypto";
import type { Actor } from "./actor.ts";
import { authnCreate } from "./authn-create.ts";
import { authnTestTokenCreate } from "./authn-test-token.ts";
import type { Authn, AuthnClaims, AuthnOptions } from "./authn-types.ts";

/** What `authnTestBearerCreate` returns. */
export type AuthnTestBearer = {
	/** Pass to `authnServerMiddlewareCreate(authn, { source: "bearer" })` (`@n8io/baseline-authn-server`) in the app under test. */
	authn: Authn;
	/** A memory issuer access token for `actor`, for an `Authorization: Bearer` header. */
	tokenFor: (actor: Actor) => Promise<string>;
};

/** What `authnTestBearerCreate` takes. */
export type AuthnTestBearerOptions = {
	/** The Project's own mapping from claims to an Actor. */
	actorFromClaims: (claims: AuthnClaims) => Actor;
	/** The Project's own lookup, when a test covers it; `null` keeps the Actor of the claims. */
	actorLookup?: AuthnOptions["actorLookup"];
};

/**
 * A memory issuer `Authn` with its own random secret, and bearer tokens for any Actor, for route
 * tests that build their own app. `actorFromClaims` is the Project's own mapping.
 */
export const authnTestBearerCreate = async ({
	actorFromClaims,
	actorLookup = null,
}: AuthnTestBearerOptions): Promise<AuthnTestBearer> => {
	const authn = await authnCreate({
		actorFromClaims,
		actorLookup,
		audience: "test",
		clientId: "test",
		clientSecret: "test",
		issuerUrl: "memory://",
		memoryIssuerAllowed: true,
		origin: "http://test.localhost",
		secret: randomBytes(32).toString("base64url"),
	});
	return {
		authn,
		tokenFor: (actor) => authnTestTokenCreate({ actor, authn }),
	};
};
