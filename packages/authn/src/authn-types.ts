import type { Actor } from "./actor.ts";

/** The one method of a logger that authn needs; the shared logger fits. */
export type AuthnLogger = {
	warn: (fields: Record<string, unknown>, message: string) => void;
};

/** The claims of a verified access token, as the provider sent them. */
export type AuthnClaims = Record<string, unknown>;

/** A person the memory issuer's sign-in page offers. */
export type AuthnMemoryUser = {
	readonly id: string;
	readonly name: string;
	readonly scopes: readonly string[];
};

/** A machine client the memory issuer's `POST /auth/token` signs tokens for. */
export type AuthnMemoryClient = {
	readonly id: string;
	readonly scopes: readonly string[];
};

/** What `authnCreate` takes. */
export type AuthnOptions = {
	/** The Server's public origin, such as `https://app.example`: the redirect and post-logout URIs are built on it, never on the request's Host. Origin only, no path; `http://` is for development and test. */
	origin: string;
	/** The provider's issuer, `https://…`, or `memory://` for the memory issuer. */
	issuerUrl: string;
	/** The Project's client at the provider. */
	clientId: string;
	/** The client's secret at the provider. */
	clientSecret: string;
	/** The `aud` every access token must carry. */
	audience: string;
	/** Base64url, at least 32 bytes; encrypts every authn cookie and keys the memory issuer. */
	secret: string;
	/** Extra authorization request params, such as `{ audience }` for a provider that asks for one. */
	authorizeParams?: Record<string, string> | null;
	/** `"client_id"` for a provider that names the client in `client_id` instead of `aud`: that claim must then equal `audience`. Default `"aud"`; any other value throws a `TypeError`. */
	audienceClaim?: "aud" | "client_id" | null;
	/** The signature algorithms an OIDC access token may use; default `RS256`, `PS256`, `ES256` and `EdDSA`. An empty list throws a `TypeError`. Unused with `memory://`, which signs with HS256. */
	accessTokenAlgorithms?: readonly string[] | null;
	/** The `typ` header every OIDC access token must carry, such as `"at+jwt"` (RFC 9068), so an ID token cannot stand in for one. `null` means no check, because not every provider sets it. Unused with `memory://`. */
	accessTokenType?: string | null;
	/** Maps the verified access token's claims to the Actor; a throw means "not an Actor". */
	actorFromClaims: (claims: AuthnClaims) => Actor;
	/**
	 * Turns the provider's Actor into the app's own, such as the user id and roles in its own table;
	 * runs on every verified token, after `actorFromClaims`. `issuer` and `claims.sub` together name
	 * the person. `{ refused: reason }` turns the person away, with a reason the app chooses, such as
	 * `"no-account"`; a throw is an outage and rejects. Unset, the provider's Actor is used as it is.
	 */
	actorLookup?:
		| ((options: {
				actor: Actor;
				claims: AuthnClaims;
				issuer: string;
		  }) => Promise<Actor | { refused: string }>)
		| null;
	/** The people the memory issuer's sign-in page offers; when unset or empty, one `dev-user` without scopes. */
	memoryUsers?: readonly AuthnMemoryUser[] | null;
	/** The machine clients the memory issuer's `POST /auth/token` serves; default none. */
	memoryClients?: readonly AuthnMemoryClient[] | null;
	/** Sends every request to an OIDC provider: discovery, key set, token, revocation. `null` means the global `fetch`. Unused with `memory://`. */
	fetch?: typeof fetch | null;
	/** Where a key set fetch that fails while the last good keys still serve is warned about, once per 30 s, and at startup a provider without an end-session endpoint. Unset, both are silent; pass the app's logger. Unused with `memory://`. */
	logger?: AuthnLogger;
	/** Must be `true` for `issuerUrl: "memory://"`; pass it only in development and test. */
	memoryIssuerAllowed?: boolean | null;
};

/** What verifying an access token found. */
export type AuthnVerified =
	| { status: "valid"; actor: Actor; expiresAt: number }
	| { status: "expired" }
	/** The token is good, but the app's `actorLookup` turned the person away. */
	| { status: "refused"; reason: string }
	| { status: "invalid" };

/** The tokens a grant or refresh returns. */
export type AuthnTokens = {
	readonly accessToken: string;
	readonly refreshToken: string | undefined;
};

/** The memory issuer of `issuerUrl` `memory://`. */
export type AuthnMemoryIssuer = {
	readonly kind: "memory";
	readonly accessTtlSeconds: number;
	readonly clients: readonly AuthnMemoryClient[];
	readonly users: readonly AuthnMemoryUser[];
	/** Signs tokens for `actor`; `expiresAt` (epoch seconds, a test's choice) replaces the access token's lifetime. */
	readonly tokensCreate: (
		actor: Actor,
		options?: { expiresAt?: number | null },
	) => Promise<AuthnTokens>;
	/** New tokens for the user of `refreshToken`, or `undefined` when it is not one or the user is gone. */
	readonly tokensRefresh: (
		refreshToken: string,
	) => Promise<AuthnTokens | undefined>;
};

/** What a sign-in after a sign-out asks the provider for, the first it supports. */
export type AuthnSignInPrompt = "login" | "select_account";

/** The values one sign-in at an OIDC provider must find again at its callback. */
export type AuthnSignInFlow = {
	readonly codeVerifier: string;
	readonly nonce: string;
	/** The `prompt` that `accountSelect` added, so a refusal of it can be told from any other. */
	readonly prompt?: AuthnSignInPrompt | undefined;
	readonly state: string;
};

/** Where `AuthnOidcIssuer.signInStart` sends the browser, and the flow to keep until the callback. */
export type AuthnSignInStarted = {
	readonly flow: AuthnSignInFlow;
	readonly url: string;
};

/**
 * What the callback's code exchange found: the tokens, or the provider's refusal (an error in the
 * callback or token response, or a state, nonce, PKCE or ID token check that failed). A network
 * failure is not a refusal; it rejects. `prompt-refused` is a provider that does not support the
 * flow's `prompt`: start the sign-in again with it as `promptRefused`.
 */
export type AuthnSignInFinished =
	| { readonly status: "signed-in"; readonly tokens: AuthnTokens }
	| { readonly status: "prompt-refused"; readonly prompt: AuthnSignInPrompt }
	| { readonly status: "refused"; readonly error: unknown };

/** What revoking a refresh token at sign-out found; a failure still signs out locally. */
export type AuthnRevoked =
	| { readonly status: "revoked" | "unsupported" }
	| { readonly status: "failed"; readonly error: unknown };

/** A discovered OIDC provider, as the routes reach it. */
export type AuthnOidcIssuer = {
	readonly kind: "oidc";
	/**
	 * Starts the authorization code flow with PKCE; `redirectUri` is the public callback URL.
	 * `accountSelect` has the provider ask which account to use (`prompt=select_account`), or for a
	 * login where it does not support that, unless `authorizeParams` sets a `prompt`.
	 * `promptRefused` is the prompt it has just refused.
	 */
	readonly signInStart: (
		redirectUri: string,
		options?: {
			accountSelect?: boolean | null;
			promptRefused?: AuthnSignInPrompt | null;
		},
	) => Promise<AuthnSignInStarted>;
	/** Exchanges the code in `callbackUrl` (the public callback URL with the provider's query). */
	readonly signInFinish: (options: {
		callbackUrl: URL;
		flow: AuthnSignInFlow;
	}) => Promise<AuthnSignInFinished>;
	/** New tokens for `refreshToken`, or `undefined` when the provider refuses it; an outage rejects. */
	readonly tokensRefresh: (
		refreshToken: string,
	) => Promise<AuthnTokens | undefined>;
	/** Revokes `refreshToken` where the provider supports it. */
	readonly refreshTokenRevoke: (refreshToken: string) => Promise<AuthnRevoked>;
	/** The provider's end-session URL, or `undefined` when it has none. */
	readonly signOutUrl: (postLogoutRedirectUri: string) => string | undefined;
};

declare const authnBrand: unique symbol;

/** What `authnCreate` returns. Pass it to the other authn functions; it has no fields of its own. */
export type Authn = { readonly [authnBrand]: true };

/** What an authn adapter (the routes and middleware of `@n8io/baseline-authn-server`) reaches through an Authn, by `authnState`. */
export type AuthnState = {
	/** The `aud` every access token must carry, as `authnCreate` was given. */
	readonly audience: string;
	readonly clientId: string;
	readonly cookieKey: Uint8Array;
	readonly issuer: AuthnMemoryIssuer | AuthnOidcIssuer;
	readonly origin: string;
	readonly verify: (accessToken: string) => Promise<AuthnVerified>;
};
