import { beforeEach, describe, expect, it } from "vitest";
import { authnCreate } from "./authn-create.ts";
import { authnState } from "./authn-state.ts";
import { authnTestMemoryOptions } from "./authn-test-helpers.ts";
import {
	type AuthnTestOidcProvider,
	authnTestIdpOrigin,
	authnTestOidcProviderCreate,
} from "./authn-test-oidc-provider.ts";
import type { AuthnOidcIssuer, AuthnOptions } from "./authn-types.ts";

const clientId = "app-client";
const redirectUri = "https://app.test/auth/callback";
let provider: AuthnTestOidcProvider;

const options = (overrides: Partial<AuthnOptions> = {}): AuthnOptions => ({
	actorFromClaims: authnTestMemoryOptions.actorFromClaims,
	audience: "api",
	clientId,
	clientSecret: "app-secret",
	fetch: (input, init) => {
		if (provider.options.down) {
			return Promise.reject(new TypeError("fetch failed"));
		}
		return provider.app.fetch(new Request(input, init));
	},
	issuerUrl: authnTestIdpOrigin,
	origin: authnTestMemoryOptions.origin,
	secret: authnTestMemoryOptions.secret,
	...overrides,
});

const stateOf = async (overrides: Partial<AuthnOptions> = {}) =>
	authnState(await authnCreate(options(overrides)), "test");

const issuerOf = async (
	overrides: Partial<AuthnOptions> = {},
): Promise<AuthnOidcIssuer> => {
	const { issuer } = await stateOf(overrides);
	if (issuer.kind !== "oidc") throw new Error("oidc issuer expected");
	return issuer;
};

// The redirect URI with the provider's answer in its query.
const redirectedWith = (answer: Record<string, string>): URL => {
	const url = new URL(redirectUri);
	for (const [name, value] of Object.entries(answer)) {
		url.searchParams.set(name, value);
	}
	return url;
};

// The provider's answer to the browser: the callback URL with a code for this sign-in.
const callbackFor = (url: string, state = new URL(url).searchParams) => {
	const code = provider.authorize(url);
	return redirectedWith({
		code,
		iss: authnTestIdpOrigin,
		state: state.get("state") ?? "null",
	});
};

const signedIn = async (issuer: AuthnOidcIssuer) => {
	const { flow, url } = await issuer.signInStart(redirectUri);
	const finished = await issuer.signInFinish({
		callbackUrl: callbackFor(url),
		flow,
	});
	if (finished.status !== "signed-in") throw new Error("sign-in expected");
	return finished.tokens;
};

beforeEach(async () => {
	provider = await authnTestOidcProviderCreate({ clientId });
});

describe("authnCreate with an OIDC provider", () => {
	it("discovers the provider and verifies its access tokens", async () => {
		const state = await stateOf();

		expect(state.issuer.kind).toBe("oidc");
		expect(await state.verify(await provider.accessToken())).toMatchObject({
			actor: { id: "user-1", kind: "user", scopes: ["foo:read"] },
			status: "valid",
		});
	});

	it("refuses a provider that advertises no jwks_uri", async () => {
		provider.options.noJwksUri = true;

		await expect(authnCreate(options())).rejects.toThrow(
			"authnCreate: the issuer advertises no jwks_uri",
		);
	});

	it("rejects when the provider cannot be reached", async () => {
		provider.options.down = true;

		await expect(authnCreate(options())).rejects.toThrow("fetch failed");
	});

	it("treats a key set that will not load as an outage, never an invalid token", async () => {
		const state = await stateOf();
		provider.options.jwksFails = true;

		await expect(state.verify(await provider.accessToken())).rejects.toThrow();
	});
});

describe("AuthnOidcIssuer.signInStart", () => {
	it("asks for a code with PKCE, state and nonce, at the redirect URI", async () => {
		const issuer = await issuerOf();
		const { flow, url } = await issuer.signInStart(redirectUri);
		const params = new URL(url).searchParams;

		expect(
			url.startsWith(new URL("/authorize?", authnTestIdpOrigin).href),
		).toBe(true);
		expect(Object.fromEntries(params)).toMatchObject({
			client_id: clientId,
			code_challenge_method: "S256",
			nonce: flow.nonce,
			redirect_uri: redirectUri,
			response_type: "code",
			scope: "openid offline_access",
			state: flow.state,
		});
		expect(params.get("code_challenge")).toMatch(/^[\w-]{43}$/);
		expect(params.get("code_challenge")).not.toBe(flow.codeVerifier);
	});

	it("starts each sign-in with its own verifier, state and nonce", async () => {
		const issuer = await issuerOf();
		const first = await issuer.signInStart(redirectUri);
		const second = await issuer.signInStart(redirectUri);

		expect(second.flow.codeVerifier).not.toBe(first.flow.codeVerifier);
		expect(second.flow.state).not.toBe(first.flow.state);
		expect(second.flow.nonce).not.toBe(first.flow.nonce);
	});

	it("adds authorizeParams, which may replace the scope", async () => {
		const issuer = await issuerOf({
			authorizeParams: { audience: "api", scope: "openid" },
		});
		const { url } = await issuer.signInStart(redirectUri);
		const params = new URL(url).searchParams;

		expect(params.get("audience")).toBe("api");
		expect(params.get("scope")).toBe("openid");
	});
});

describe("AuthnOidcIssuer.signInFinish", () => {
	it("exchanges the code for an access and a refresh token", async () => {
		const issuer = await issuerOf();
		const state = await stateOf();
		const tokens = await signedIn(issuer);

		expect(provider.refreshTokens.has(tokens.refreshToken ?? "")).toBe(true);
		expect(await state.verify(tokens.accessToken)).toMatchObject({
			status: "valid",
		});
	});

	it("reports a provider without a refresh token as none", async () => {
		provider.options.noRefreshToken = true;
		const tokens = await signedIn(await issuerOf());

		expect(tokens.refreshToken).toBeUndefined();
	});

	it("reports a code the provider refuses as refused", async () => {
		const issuer = await issuerOf();
		const { flow, url } = await issuer.signInStart(redirectUri);
		const callbackUrl = callbackFor(url);
		callbackUrl.searchParams.set("code", "not-a-code");

		expect(await issuer.signInFinish({ callbackUrl, flow })).toMatchObject({
			status: "refused",
		});
	});

	it.each([
		["a state that does not match", { state: "another" }],
		[
			"a verifier that does not match the challenge",
			{ codeVerifier: "x".repeat(43) },
		],
	])("reports %s as refused", async (_, flowPatch) => {
		const issuer = await issuerOf();
		const { flow, url } = await issuer.signInStart(redirectUri);

		expect(
			await issuer.signInFinish({
				callbackUrl: callbackFor(url),
				flow: { ...flow, ...flowPatch },
			}),
		).toMatchObject({ status: "refused" });
	});

	it("reports an answer without an ID token as refused", async () => {
		provider.options.noIdToken = true;
		const issuer = await issuerOf();
		const { flow, url } = await issuer.signInStart(redirectUri);

		expect(
			await issuer.signInFinish({ callbackUrl: callbackFor(url), flow }),
		).toMatchObject({ status: "refused" });
	});

	it("reports an error the provider sends back as refused", async () => {
		const issuer = await issuerOf();
		const { flow } = await issuer.signInStart(redirectUri);
		const callbackUrl = redirectedWith({
			error: "access_denied",
			state: flow.state,
		});

		expect(await issuer.signInFinish({ callbackUrl, flow })).toMatchObject({
			status: "refused",
		});
	});

	it("rejects when the provider cannot be reached, never refused", async () => {
		const issuer = await issuerOf();
		const { flow, url } = await issuer.signInStart(redirectUri);
		const callbackUrl = callbackFor(url);
		provider.options.down = true;

		await expect(issuer.signInFinish({ callbackUrl, flow })).rejects.toThrow(
			"fetch failed",
		);
	});
});

describe("AuthnOidcIssuer.tokensRefresh", () => {
	it("trades a refresh token for new tokens, rotated", async () => {
		const issuer = await issuerOf();
		const { refreshToken = "" } = await signedIn(issuer);
		const refreshed = await issuer.tokensRefresh(refreshToken);

		expect(refreshed?.accessToken.split(".")).toHaveLength(3);
		expect(refreshed?.refreshToken).not.toBe(refreshToken);
		expect(provider.refreshTokens.has(refreshed?.refreshToken ?? "")).toBe(
			true,
		);
	});

	it("keeps the refresh token when the provider does not rotate it", async () => {
		provider.options.rotate = false;
		const issuer = await issuerOf();
		const { refreshToken = "" } = await signedIn(issuer);

		expect((await issuer.tokensRefresh(refreshToken))?.refreshToken).toBe(
			refreshToken,
		);
	});

	it("answers undefined when the provider refuses the refresh token", async () => {
		const issuer = await issuerOf();

		expect(await issuer.tokensRefresh("unknown")).toBeUndefined();
	});

	it("rejects when the provider fails, never signing anyone out", async () => {
		const issuer = await issuerOf();
		const { refreshToken = "" } = await signedIn(issuer);
		provider.app.fetch = async () =>
			Response.json({ error: "server_error" }, { status: 503 });

		await expect(issuer.tokensRefresh(refreshToken)).rejects.toThrow();
	});

	it("rejects when the provider cannot be reached", async () => {
		const issuer = await issuerOf();
		provider.options.down = true;

		await expect(issuer.tokensRefresh("any")).rejects.toThrow("fetch failed");
	});
});

describe("AuthnOidcIssuer.refreshTokenRevoke", () => {
	it("revokes a refresh token at the provider", async () => {
		const issuer = await issuerOf();
		const { refreshToken = "" } = await signedIn(issuer);

		expect(await issuer.refreshTokenRevoke(refreshToken)).toStrictEqual({
			status: "revoked",
		});
		expect(provider.revoked).toStrictEqual([refreshToken]);
	});

	it("answers unsupported, sending nothing, for a provider without revocation", async () => {
		provider.options.noRevocation = true;
		const issuer = await issuerOf();

		expect(await issuer.refreshTokenRevoke("any")).toStrictEqual({
			status: "unsupported",
		});
		expect(provider.revoked).toStrictEqual([]);
	});

	it("answers failed with the error when the provider fails", async () => {
		provider.options.revokeFails = true;
		const issuer = await issuerOf();
		const revoked = await issuer.refreshTokenRevoke("any");

		expect(revoked.status).toBe("failed");
		expect(revoked).toHaveProperty("error");
	});
});

describe("AuthnOidcIssuer.signOutUrl", () => {
	it("names the client and where to come back", async () => {
		const issuer = await issuerOf();
		const url = new URL(issuer.signOutUrl("https://app.test/") ?? "");

		expect(url.origin + url.pathname).toBe(
			new URL("/logout", authnTestIdpOrigin).href,
		);
		expect(url.searchParams.get("client_id")).toBe(clientId);
		expect(url.searchParams.get("post_logout_redirect_uri")).toBe(
			"https://app.test/",
		);
	});

	it("answers undefined for a provider without an end-session endpoint", async () => {
		provider.options.noEndSession = true;
		const issuer = await issuerOf();

		expect(issuer.signOutUrl("https://app.test/")).toBeUndefined();
	});

	it("warns at startup that a sign-out cannot end such a provider's session", async () => {
		const warned: string[] = [];
		const logger = {
			warn: (_fields: object, message: string) => {
				warned.push(message);
			},
		};
		await issuerOf({ logger });
		expect(warned).toEqual([]);

		provider.options.noEndSession = true;
		await issuerOf({ logger });
		expect(warned).toEqual([
			"The provider has no end_session_endpoint; a sign-out leaves its session open and the next sign-in asks which account",
		]);
	});
});
