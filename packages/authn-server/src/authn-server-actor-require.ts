import type { Actor } from "@n8io/baseline-authn";
import { AuthnRequiredError } from "@n8io/baseline-authn/adapter";
import type { Context } from "hono";

/** The signed-in Actor of an API request; throws `AuthnRequiredError` (401) when there is none. */
export const authnServerActorRequire = (c: Context): Actor => {
	const actor = c.var.actor;
	if (actor === undefined) throw new AuthnRequiredError();
	return actor;
};
