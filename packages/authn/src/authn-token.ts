import { decodeJwt } from "jose";

/**
 * When an access token says it expires, in epoch ms, read without verifying it; `undefined` when
 * it is not a JWT or has no `exp`. Only to skip work on a token about to lapse: verify it before
 * trusting anything in it.
 */
export const authnTokenExpiresAt = (
	accessToken: string,
): number | undefined => {
	try {
		const { exp } = decodeJwt(accessToken);
		return exp === undefined ? undefined : exp * 1000;
	} catch {
		return undefined;
	}
};
