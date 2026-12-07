import { authnStates } from "./authn-states.ts";
import type { Authn, AuthnState } from "./authn-types.ts";

/**
 * The state behind an `Authn`, for an authn adapter such as `@n8io/baseline-authn-server`; `caller`
 * names the adapter's function in the `TypeError` it throws for anything `authnCreate` did not return.
 */
export const authnState = (authn: Authn, caller: string): AuthnState => {
	const state = authnStates.get(authn);
	if (state === undefined) {
		throw new TypeError(`${caller}: authn must come from authnCreate`);
	}
	return state;
};
