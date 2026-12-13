import type { Actor } from "./actor.ts";
import { authnState } from "./authn-state.ts";
import type { Authn } from "./authn-types.ts";

/** What `authnTestTokenCreate` takes. */
export type AuthnTestTokenOptions = {
	/** The Actor the token is for. */
	actor: Actor;
	/** A memory issuer `Authn`. */
	authn: Authn;
	/** Seconds from now until the token expires; negative for one that already lapsed. `null` means the memory issuer's own lifetime, 15 minutes. */
	expiresInSeconds?: number | null;
};

/**
 * Signs an access token for `actor` with the memory issuer, for the bearer calls of tests that
 * hold the `Authn`. `expiresInSeconds` makes "time passes" a token that already lapsed, never a
 * clock the code under test reads.
 */
export const authnTestTokenCreate = async ({
	actor,
	authn,
	expiresInSeconds,
}: AuthnTestTokenOptions): Promise<string> => {
	const { issuer } = authnState(authn, "authnTestTokenCreate");
	if (issuer.kind !== "memory") {
		throw new TypeError(
			"authnTestTokenCreate: authn must use issuerUrl memory://",
		);
	}
	const expiresAt =
		expiresInSeconds == null
			? null
			: Math.floor(Date.now() / 1000) + expiresInSeconds;
	return (await issuer.tokensCreate(actor, { expiresAt })).accessToken;
};
