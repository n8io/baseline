import type { Authn, AuthnState } from "./authn-types.ts";

export const authnStates: WeakMap<Authn, AuthnState> = new WeakMap<
	Authn,
	AuthnState
>();
