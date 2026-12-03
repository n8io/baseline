import type { Actor, AuthnClaims, AuthnOptions } from "@n8io/baseline-authn";

// Copied from packages/authn/src/authn-test-helpers.ts (the secret, the claims mapping and the
// memory options); keep the two in step. test/copies-in-step.test.ts fails when they drift.

export const authnServerTestOrigin: string = "https://app.test";
export const authnServerTestSecret: string = Buffer.alloc(32, 7).toString(
	"base64url",
);

// The Template's default mapping: `sub`, space-separated `scope`, `gty` for machines.
export const authnServerTestActorFromClaims = (claims: AuthnClaims): Actor => ({
	id: String(claims["sub"]),
	kind: claims["gty"] === "client-credentials" ? "client" : "user",
	scopes:
		typeof claims["scope"] === "string" && claims["scope"] !== ""
			? claims["scope"].split(" ")
			: [],
});

export const authnServerTestMemoryOptions: AuthnOptions = {
	actorFromClaims: authnServerTestActorFromClaims,
	audience: "dev",
	clientId: "dev",
	clientSecret: "dev",
	issuerUrl: "memory://",
	memoryClients: [{ id: "feed", scopes: ["foo:read", "foo:update"] }],
	memoryUsers: [
		{ id: "dev-user", name: "Dev user", scopes: [] },
		{
			id: "dev-admin",
			name: "Dev admin",
			scopes: ["foo:delete", "foo:update"],
		},
	],
	memoryIssuerAllowed: true,
	origin: "https://app.test",
	secret: authnServerTestSecret,
};

/** A cookie jar for `app.request`: keeps what Set-Cookie sends, by name. */
export type AuthnServerTestCookieJar = {
	get: (name: string) => string | undefined;
	header: () => string;
	store: (res: Response) => void;
};

export const authnServerTestCookieJarCreate = (): AuthnServerTestCookieJar => {
	const cookies = new Map<string, string>();
	return {
		get: (name: string): string | undefined => cookies.get(name),
		header: (): string =>
			[...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
		store: (res: Response): void => {
			for (const line of res.headers.getSetCookie()) {
				const [pair = ""] = line.split(";");
				const index = pair.indexOf("=");
				const name = pair.slice(0, index);
				const value = pair.slice(index + 1);
				if (value === "" || /max-age=0/i.test(line)) cookies.delete(name);
				else cookies.set(name, value);
			}
		},
	};
};

/** The Set-Cookie line for `name`, or undefined. */
export const authnServerTestSetCookieLine = (
	res: Response,
	name: string,
): string | undefined =>
	res.headers.getSetCookie().find((line) => line.startsWith(`${name}=`));

export type AuthnServerTestPageBody = {
	actor: Actor | null;
	expiresAt: number | null;
};

/** The test page route's JSON: what `authnServerMiddlewareCreate` set. */
export const authnServerTestPageBodyRead = async (
	res: Response,
): Promise<AuthnServerTestPageBody> =>
	(await res.json()) as AuthnServerTestPageBody;
