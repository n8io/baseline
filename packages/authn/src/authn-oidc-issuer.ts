import {
	createRemoteJWKSet,
	type JWTVerifyGetKey,
	customFetch as joseCustomFetch,
} from "jose";
import {
	AuthorizationResponseError,
	authorizationCodeGrant,
	buildAuthorizationUrl,
	buildEndSessionUrl,
	ClientError,
	type Configuration,
	calculatePKCECodeChallenge,
	customFetch as clientCustomFetch,
	discovery,
	ResponseBodyError,
	randomNonce,
	randomPKCECodeVerifier,
	randomState,
	refreshTokenGrant,
	tokenRevocation,
	WWWAuthenticateChallengeError,
} from "openid-client";
import { authnJwksStaleCreate } from "./authn-jwks.ts";
import type {
	AuthnOidcIssuer,
	AuthnOptions,
	AuthnRevoked,
	AuthnSignInFinished,
	AuthnSignInFlow,
	AuthnSignInPrompt,
	AuthnTokens,
} from "./authn-types.ts";

// What the provider can refuse: an error in the callback or token response, or a check
// (state, nonce, PKCE, id token) that fails. Network failures are not in this list; they throw.
const authnProviderRefusalIs = (error: unknown): boolean =>
	error instanceof AuthorizationResponseError ||
	error instanceof ResponseBodyError ||
	error instanceof WWWAuthenticateChallengeError ||
	error instanceof ClientError;

// What a sign-in after a sign-out asks for, best first. Clerk refuses `select_account`.
const signInPrompts: readonly AuthnSignInPrompt[] = ["select_account", "login"];

// The first prompt after `refused` that the provider may support. Many providers that do support
// `select_account` (Google) list no prompts, so without a list each is tried.
const signInPromptNext = (
	config: Configuration,
	refused: AuthnSignInPrompt | null,
): AuthnSignInPrompt | undefined => {
	const supported = config.serverMetadata()["prompt_values_supported"];
	return signInPrompts
		.slice(refused === null ? 0 : signInPrompts.indexOf(refused) + 1)
		.find((prompt) => !Array.isArray(supported) || supported.includes(prompt));
};

const signInFinish = async ({
	callbackUrl,
	config,
	flow,
}: {
	callbackUrl: URL;
	config: Configuration;
	flow: AuthnSignInFlow;
}): Promise<AuthnSignInFinished> => {
	try {
		const tokens = await authorizationCodeGrant(config, callbackUrl, {
			expectedNonce: flow.nonce,
			expectedState: flow.state,
			idTokenExpected: true,
			pkceCodeVerifier: flow.codeVerifier,
		});
		return {
			status: "signed-in",
			tokens: {
				accessToken: tokens.access_token,
				refreshToken: tokens.refresh_token,
			},
		};
	} catch (error) {
		if (!authnProviderRefusalIs(error)) throw error;
		// The state was checked before the provider's error was read, so this answers our own request.
		if (
			flow.prompt !== undefined &&
			error instanceof AuthorizationResponseError &&
			error.error === "invalid_request"
		) {
			return { prompt: flow.prompt, status: "prompt-refused" };
		}
		return { error, status: "refused" };
	}
};

const tokensRefresh = async (
	config: Configuration,
	refreshToken: string,
): Promise<AuthnTokens | undefined> => {
	try {
		const tokens = await refreshTokenGrant(config, refreshToken);
		return {
			accessToken: tokens.access_token,
			// Providers that do not rotate refresh tokens send none back; keep the one we have.
			refreshToken: tokens.refresh_token ?? refreshToken,
		};
	} catch (error) {
		// Only the provider saying no (an OAuth error body such as `invalid_grant`) signs the user
		// out. openid-client reports a 5xx as a ClientError and an outage as a TypeError; both throw,
		// so a provider hiccup never signs everyone out.
		if (error instanceof ResponseBodyError) return undefined;
		throw error;
	}
};

// Revokes the refresh token where the provider supports it; a failure still signs out locally.
const refreshTokenRevoke = async (
	config: Configuration,
	refreshToken: string,
): Promise<AuthnRevoked> => {
	if (config.serverMetadata().revocation_endpoint === undefined) {
		return { status: "unsupported" };
	}
	try {
		await tokenRevocation(config, refreshToken, {
			token_type_hint: "refresh_token",
		});
		return { status: "revoked" };
	} catch (error) {
		return { error, status: "failed" };
	}
};

const issuerFromConfig = (
	config: Configuration,
	options: AuthnOptions,
): AuthnOidcIssuer => ({
	kind: "oidc",
	refreshTokenRevoke: (refreshToken) =>
		refreshTokenRevoke(config, refreshToken),
	signInFinish: ({ callbackUrl, flow }) =>
		signInFinish({ callbackUrl, config, flow }),
	signInStart: async (redirectUri, { accountSelect, promptRefused } = {}) => {
		const flow = {
			codeVerifier: randomPKCECodeVerifier(),
			nonce: randomNonce(),
			prompt:
				accountSelect && options.authorizeParams?.["prompt"] === undefined
					? signInPromptNext(config, promptRefused ?? null)
					: undefined,
			state: randomState(),
		};
		const url = buildAuthorizationUrl(config, {
			scope: "openid offline_access",
			...(flow.prompt === undefined ? {} : { prompt: flow.prompt }),
			...options.authorizeParams,
			code_challenge: await calculatePKCECodeChallenge(flow.codeVerifier),
			code_challenge_method: "S256",
			nonce: flow.nonce,
			redirect_uri: redirectUri,
			state: flow.state,
		});
		return { flow, url: url.href };
	},
	signOutUrl: (postLogoutRedirectUri) =>
		config.serverMetadata().end_session_endpoint === undefined
			? undefined
			: buildEndSessionUrl(config, {
					client_id: options.clientId,
					post_logout_redirect_uri: postLogoutRedirectUri,
				}).href,
	tokensRefresh: (refreshToken) => tokensRefresh(config, refreshToken),
});

export const authnOidcIssuerCreate = async (
	options: AuthnOptions,
): Promise<{
	issuer: AuthnOidcIssuer;
	issuerId: string;
	jwks: JWTVerifyGetKey;
}> => {
	const fetchOption = options.fetch ?? null;
	const config = await discovery(
		new URL(options.issuerUrl),
		options.clientId,
		options.clientSecret,
		undefined,
		fetchOption === null
			? undefined
			: {
					[clientCustomFetch]: (url, init) =>
						fetchOption(url, init as RequestInit),
				},
	);
	const metadata = config.serverMetadata();
	if (metadata.jwks_uri === undefined) {
		throw new TypeError("authnCreate: the issuer advertises no jwks_uri");
	}
	if (metadata.end_session_endpoint === undefined) {
		options.logger?.warn(
			{ issuer: metadata.issuer },
			"The provider has no end_session_endpoint; a sign-out leaves its session open and the next sign-in asks which account",
		);
	}
	return {
		issuer: issuerFromConfig(config, options),
		issuerId: metadata.issuer,
		jwks: authnJwksStaleCreate({
			logger: options.logger,
			remote: createRemoteJWKSet(
				new URL(metadata.jwks_uri),
				fetchOption === null ? undefined : { [joseCustomFetch]: fetchOption },
			),
		}),
	};
};
