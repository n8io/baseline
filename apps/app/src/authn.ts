// Provider-specific, with actor-from-claims.ts: switching providers edits both and the AUTHN_* env vars.
import type {
	AuthnMemoryClient,
	AuthnMemoryUser,
	AuthnOptions,
} from "@n8io/baseline-authn";

type AuthnEnv = {
	APP_URL: string;
	AUTHN_AUDIENCE: string;
	AUTHN_CLIENT_ID: string;
	AUTHN_CLIENT_SECRET: string;
	AUTHN_ISSUER_URL: string;
	AUTHN_SECRET: string;
};

export const authnProviderOptionsCreate = (
	env: AuthnEnv,
): Omit<AuthnOptions, "actorFromClaims" | "memoryUsers"> => ({
	audience: env.AUTHN_AUDIENCE,
	// "client_id" for Cognito without a resource binding.
	audienceClaim: "aud",
	// Auth0: { audience: env.AUTHN_AUDIENCE }; Entra: { scope: "openid offline_access api://<app-id>/.default" }.
	authorizeParams: {},
	clientId: env.AUTHN_CLIENT_ID,
	clientSecret: env.AUTHN_CLIENT_SECRET,
	issuerUrl: env.AUTHN_ISSUER_URL,
	origin: env.APP_URL,
	secret: env.AUTHN_SECRET,
});

/**
 * The users the memory issuer's sign-in page offers, in development and test only. Add one user per
 * role, each holding that role's scopes, so every role can be tried in the browser.
 */
export const authnMemoryUsersCreate = (scopes: string[]): AuthnMemoryUser[] => [
	{ id: "dev-user", name: "Dev user", scopes: [] },
	{ id: "dev-admin", name: "Dev admin", scopes },
];

/** The machine clients scripts fetch a token for: `authnMemoryTokenFetch({ baseUrl, clientId: "dev-client" })`. */
export const authnMemoryClientsCreate = (
	scopes: string[],
): AuthnMemoryClient[] => [{ id: "dev-client", scopes }];
