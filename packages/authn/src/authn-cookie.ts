import { EncryptJWT, jwtDecrypt } from "jose";
import { authnSecretKeyDerive } from "./authn-secret-key.ts";

/** The name of each authn cookie. */
export const authnCookieNames = {
	access: "__Host-authn",
	flow: "__Secure-authn-flow",
	refresh: "__Secure-authn-refresh",
	signedOut: "__Secure-authn-signed-out",
} as const;

/** One of the authn cookies, by its key in `authnCookieNames`. */
export type AuthnCookieName = keyof typeof authnCookieNames;

/** How an adapter writes one authn cookie: its path and lifetime, and the flags every authn cookie carries. */
export type AuthnCookieSettings = {
	readonly httpOnly: true;
	readonly maxAge: number;
	readonly path: string;
	readonly sameSite: "Lax";
	readonly secure: true;
};

const signedInMaxAgeSeconds = 30 * 24 * 60 * 60;
const flowMaxAgeSeconds = 10 * 60;
const cookieFlags = { httpOnly: true, sameSite: "Lax", secure: true } as const;

/** Paths and lifetimes per cookie (`maxAge` in seconds, as `Set-Cookie` reads it). Every cookie is HttpOnly, Secure and SameSite=Lax. */
export const authnCookieSettings: Readonly<
	Record<AuthnCookieName, AuthnCookieSettings>
> = {
	access: { ...cookieFlags, maxAge: signedInMaxAgeSeconds, path: "/" },
	flow: { ...cookieFlags, maxAge: flowMaxAgeSeconds, path: "/auth/callback" },
	refresh: { ...cookieFlags, maxAge: signedInMaxAgeSeconds, path: "/auth" },
	signedOut: { ...cookieFlags, maxAge: signedInMaxAgeSeconds, path: "/auth" },
};

/** The cookie encryption key derived from `secret`. */
export const authnCookieKey = (secret: string): Uint8Array =>
	authnSecretKeyDerive({ info: "baseline-authn cookie", secret });

/** Encrypts `value` for the named cookie. The cookie's name is bound into the ciphertext. */
export const authnCookieSeal = ({
	key,
	name,
	value,
}: {
	key: Uint8Array;
	name: AuthnCookieName;
	value: string;
}): Promise<string> =>
	new EncryptJWT({ v: value })
		.setProtectedHeader({ alg: "dir", enc: "A256GCM" })
		.setAudience(name)
		.setExpirationTime(`${authnCookieSettings[name].maxAge}s`)
		.encrypt(key);

/**
 * Decrypts a cookie's sealed value: `"invalid"` when it does not decrypt with this secret, has
 * expired, or belongs to another cookie name.
 */
export const authnCookieOpen = async ({
	key,
	name,
	sealed,
}: {
	key: Uint8Array;
	name: AuthnCookieName;
	sealed: string;
}): Promise<string | "invalid"> => {
	try {
		const { payload } = await jwtDecrypt(sealed, key, { audience: name });
		return typeof payload["v"] === "string" ? payload["v"] : "invalid";
	} catch {
		return "invalid";
	}
};
