import { createHash, randomUUID } from "node:crypto";
import { exportJWK, generateKeyPair, type JWTPayload, SignJWT } from "jose";

/** The issuer `authnTestOidcProviderCreate` serves; pass it as `issuerUrl`. */
export const authnTestIdpOrigin: string = "https://idp.test";

// The discovery document; each flag leaves one endpoint out of it.
const discoveryCreate = (flags: {
	noEndSession: boolean;
	noJwksUri: boolean;
	noRevocation: boolean;
}): Response =>
	Response.json({
		authorization_endpoint: new URL("/authorize", authnTestIdpOrigin).href,
		...(flags.noEndSession
			? {}
			: { end_session_endpoint: new URL("/logout", authnTestIdpOrigin).href }),
		issuer: authnTestIdpOrigin,
		...(flags.noJwksUri
			? {}
			: { jwks_uri: new URL("/jwks", authnTestIdpOrigin).href }),
		...(flags.noRevocation
			? {}
			: { revocation_endpoint: new URL("/revoke", authnTestIdpOrigin).href }),
		token_endpoint: new URL("/token", authnTestIdpOrigin).href,
	});

type Grant = { challenge: string; nonce: string; sub: string; scope: string };

/** What `authnTestOidcProviderCreate` takes. */
export type AuthnTestOidcProviderOptions = {
	/** The Project's client at the provider: the audience of its ID tokens. */
	clientId: string;
};

/** A test OIDC provider: what it serves, and switches a test flips to make it misbehave. */
export type AuthnTestOidcProvider = {
	/** An access token as the provider would issue it, for bearer calls. */
	accessToken: (sub?: string) => Promise<string>;
	/** Answers the provider's endpoints; a test may swap `fetch` to answer one request differently. */
	// mutable: a test replaces fetch to answer one request differently.
	app: { fetch: (request: Request) => Promise<Response> };
	/** What the user's browser would get back from the authorize page: a code for this request. */
	authorize: (authorizeUrl: string, sub?: string) => string;
	/** The refresh tokens revoked so far. */
	revoked: readonly string[];
	/** Switches a test flips; the provider reads them on every request. */
	// mutable: a test flips a switch between requests.
	options: {
		/** How long the next access token lives, as jose reads it (`"10m"`, `"30s"`); a test shortens it to get a token that is nearly spent. */
		accessTtl: string;
		accessAudience: string;
		down: boolean;
		jwksFails: boolean;
		/** Leaves `end_session_endpoint` out of the discovery document. */
		noEndSession: boolean;
		/** Answers the code exchange without an ID token. */
		noIdToken: boolean;
		/** Leaves `jwks_uri` out of the discovery document. */
		noJwksUri: boolean;
		noRefreshToken: boolean;
		/** Leaves `revocation_endpoint` out of the discovery document. */
		noRevocation: boolean;
		revokeFails: boolean;
		rotate: boolean;
	};
	// mutable: a test clears it to make the provider refuse every refresh token.
	refreshTokens: Set<string>;
};

/**
 * A minimal OIDC provider in memory: discovery, JWKS, authorization code with PKCE, refresh,
 * revocation and end session. Pass `(input, init) => provider.app.fetch(new Request(input, init))`
 * as `authnCreate`'s `fetch`, with `issuerUrl: authnTestIdpOrigin`.
 */
export const authnTestOidcProviderCreate = async ({
	clientId,
}: AuthnTestOidcProviderOptions): Promise<AuthnTestOidcProvider> => {
	const { privateKey, publicKey } = await generateKeyPair("RS256");
	const jwk = { ...(await exportJWK(publicKey)), alg: "RS256", kid: "k1" };
	const grants = new Map<string, Grant>();
	const refreshTokens = new Set<string>();
	const revoked: string[] = [];
	const options = {
		accessAudience: "api",
		accessTtl: "10m",
		down: false,
		jwksFails: false,
		noEndSession: false,
		noIdToken: false,
		noJwksUri: false,
		noRefreshToken: false,
		noRevocation: false,
		revokeFails: false,
		rotate: true,
	};
	const sign = ({
		audience,
		claims,
		sub,
		ttl,
	}: {
		audience: string;
		claims: JWTPayload;
		sub: string;
		ttl: string;
	}) =>
		new SignJWT(claims)
			.setProtectedHeader({ alg: "RS256", kid: "k1" })
			.setIssuer(authnTestIdpOrigin)
			.setSubject(sub)
			.setAudience(audience)
			.setIssuedAt()
			.setExpirationTime(ttl)
			.sign(privateKey);
	const tokens = async (
		grant: Omit<Grant, "challenge">,
		withIdToken: boolean,
	) => {
		const refreshToken = randomUUID();
		refreshTokens.add(refreshToken);
		return {
			access_token: await sign({
				claims: { scope: grant.scope },
				audience: options.accessAudience,
				sub: grant.sub,
				ttl: options.accessTtl,
			}),
			expires_in: 600,
			refresh_token: refreshToken,
			token_type: "Bearer",
			...(withIdToken
				? {
						id_token: await sign({
							claims: { nonce: grant.nonce },
							audience: clientId,
							sub: grant.sub,
							ttl: "10m",
						}),
					}
				: {}),
		};
	};

	const keySet = () =>
		options.jwksFails
			? Response.json({ error: "unavailable" }, { status: 503 })
			: Response.json({ keys: [jwk] });
	const invalidGrant = () =>
		Response.json({ error: "invalid_grant" }, { status: 400 });
	const tokenByCode = async (body: URLSearchParams) => {
		const code = body.get("code") ?? "";
		const grant = grants.get(code);
		grants.delete(code);
		const challenge = createHash("sha256")
			.update(body.get("code_verifier") ?? "")
			.digest("base64url");
		if (grant === undefined || grant.challenge !== challenge) {
			return invalidGrant();
		}
		const issued = await tokens(grant, !options.noIdToken);
		if (!options.noRefreshToken) return Response.json(issued);
		refreshTokens.delete(issued.refresh_token);
		const { refresh_token: _, ...withoutRefresh } = issued;
		return Response.json(withoutRefresh);
	};
	const tokenByRefresh = async (body: URLSearchParams) => {
		const presented = body.get("refresh_token") ?? "";
		if (!refreshTokens.has(presented)) return invalidGrant();
		const fresh = await tokens(
			{ nonce: "", scope: "foo:read", sub: "user-1" },
			false,
		);
		if (!options.rotate) {
			refreshTokens.delete(fresh.refresh_token);
			const { refresh_token: _, ...rest } = fresh;
			return Response.json(rest);
		}
		refreshTokens.delete(presented);
		return Response.json(fresh);
	};
	const token = (body: URLSearchParams) => {
		const grantType = body.get("grant_type");
		if (grantType === "authorization_code") return tokenByCode(body);
		if (grantType === "refresh_token") return tokenByRefresh(body);
		return Response.json({ error: "unsupported_grant_type" }, { status: 400 });
	};
	const revoke = (body: URLSearchParams) => {
		if (options.revokeFails) {
			return Response.json({ error: "server_error" }, { status: 500 });
		}
		const presented = body.get("token") ?? "";
		revoked.push(presented);
		refreshTokens.delete(presented);
		return new Response(null, { status: 200 });
	};
	const app = {
		fetch: async (request: Request): Promise<Response> => {
			const route = `${request.method} ${new URL(request.url).pathname}`;
			if (route === "GET /.well-known/openid-configuration")
				return discoveryCreate(options);
			if (route === "GET /jwks") return keySet();
			if (route === "POST /token") {
				return token(new URLSearchParams(await request.text()));
			}
			if (route === "POST /revoke") {
				return revoke(new URLSearchParams(await request.text()));
			}
			return new Response(null, { status: 404 });
		},
	};

	return {
		accessToken: (sub = "user-1") =>
			sign({
				claims: { scope: "foo:read" },
				audience: options.accessAudience,
				sub,
				ttl: options.accessTtl,
			}),
		app,
		authorize: (authorizeUrl, sub = "user-1") => {
			const params = new URL(authorizeUrl).searchParams;
			const code = randomUUID();
			grants.set(code, {
				challenge: params.get("code_challenge") ?? "",
				nonce: params.get("nonce") ?? "",
				scope: "foo:read",
				sub,
			});
			return code;
		},
		options,
		refreshTokens,
		revoked,
	};
};
