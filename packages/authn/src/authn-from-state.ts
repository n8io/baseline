import { authnStates } from "./authn-states.ts";
import type { Authn, AuthnState } from "./authn-types.ts";

/** Wraps `state` in a fresh `Authn`; only `authnCreate` calls it. */
export const authnFromState = (state: AuthnState): Authn => {
	const authn = Object.freeze({}) as Authn;
	authnStates.set(authn, state);
	return authn;
};
