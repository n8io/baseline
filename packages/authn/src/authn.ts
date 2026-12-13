// legacy: do not copy, see #999
import { authnCookieKey } from "./authn-cookie.ts";
import { authnFromState } from "./authn-from-state.ts";
import { authnMemoryIssuerCreate } from "./authn-memory-issuer.ts";
import { authnOidcIssuerCreate } from "./authn-oidc-issuer.ts";

import type { Authn, AuthnOptions } from "./authn-types.ts";
import { authnVerifyAlgorithms, authnVerifyCreate } from "./authn-verify.ts";
import { memoryAlgorithm } from "./memory-algorithm.ts";
import { memoryIssuerUrl } from "./memory-issuer-url.ts";

export { authnState } from "./authn-state.ts";
export type {
	Authn,
	AuthnClaims,
	AuthnMemoryClient,
	AuthnMemoryIssuer,
	AuthnMemoryUser,
	AuthnOidcIssuer,
	AuthnOptions,
	AuthnRevoked,
	AuthnSignInFinished,
	AuthnSignInFlow,
	AuthnSignInStarted,
	AuthnState,
	AuthnTokens,
	AuthnVerified,
} from "./authn-types.ts";

const authnAudienceClaimCheck = (options: AuthnOptions): void => {
	const claim = options.audienceClaim;
	if (claim == null || claim === "aud" || claim === "client_id") return;
	throw new TypeError(
		`authnCreate: audienceClaim must be "aud" or "client_id", found "${claim}"`,
	);
};

const authnAccessTokenCheck = (options: AuthnOptions): void => {
	const { accessTokenAlgorithms: algorithms, accessTokenType: type } = options;
	if (algorithms != null && algorithms.length === 0) {
		throw new TypeError(
			"authnCreate: accessTokenAlgorithms must name at least one algorithm, found []",
		);
	}
	if (type === "") {
		throw new TypeError(
			'authnCreate: accessTokenType must not be empty, found ""',
		);
	}
};

const authnOriginCheck = (options: AuthnOptions): void => {
	const parsed = URL.canParse(options.origin) ? new URL(options.origin) : null;
	if (
		parsed !== null &&
		(parsed.protocol === "https:" || parsed.protocol === "http:") &&
		parsed.origin === options.origin
	) {
		return;
	}
	throw new TypeError(
		`authnCreate: origin must be an http(s) origin with no path, such as https://app.example, found "${options.origin}"`,
	);
};

const authnIssuerUrlCheck = (options: AuthnOptions): void => {
	if (options.issuerUrl === memoryIssuerUrl) {
		if (options.memoryIssuerAllowed === true) return;
		throw new TypeError(
			"authnCreate: issuerUrl memory:// signs anyone in without a password; pass memoryIssuerAllowed: true, in development and test only",
		);
	}
	if (options.issuerUrl.startsWith("https://")) return;
	throw new TypeError(
		"authnCreate: issuerUrl must start with https:// or be memory://",
	);
};

/**
 * Discovers the provider (or starts the memory issuer for `memory://`) and returns what the
 * routes and middleware of `@n8io/baseline-authn-server` and `authnTestTokenCreate` need. Throws on a secret under 32 bytes, a
 * URL scheme other than https:// or memory://, an `origin` that is not an http(s) origin, memory:// without `memoryIssuerAllowed`, an id
 * listed twice in `memoryUsers` or `memoryClients`, or an unreachable provider.
 */
export const authnCreate = async (options: AuthnOptions): Promise<Authn> => {
	authnOriginCheck(options);
	authnIssuerUrlCheck(options);
	authnAudienceClaimCheck(options);
	authnAccessTokenCheck(options);
	const cookieKey = authnCookieKey(options.secret);
	if (options.issuerUrl === memoryIssuerUrl) {
		const { issuer, key } = authnMemoryIssuerCreate(options);
		return authnFromState({
			clientId: options.clientId,
			cookieKey,
			issuer,
			origin: options.origin,
			verify: authnVerifyCreate({
				algorithms: [memoryAlgorithm],
				issuer: memoryIssuerUrl,
				jwks: async () => key,
				options,
			}),
		});
	}
	const { issuer, issuerId, jwks } = await authnOidcIssuerCreate(options);
	return authnFromState({
		clientId: options.clientId,
		cookieKey,
		issuer,
		origin: options.origin,
		verify: authnVerifyCreate({
			algorithms: options.accessTokenAlgorithms ?? authnVerifyAlgorithms,
			issuer: issuerId,
			jwks,
			options,
			type: options.accessTokenType ?? null,
		}),
	});
};
