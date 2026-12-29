import {
	type AuthnCookieName,
	authnCookieNames,
	authnCookieOpen,
	authnCookieSeal,
	authnCookieSettings,
} from "@n8io/baseline-authn/adapter";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

// The most a browser keeps for one cookie's name and value together.
const cookieBytesMax = 4096;

/**
 * Encrypts `value` into the named cookie of the response. `false`, setting nothing, when the
 * result is past what a browser keeps.
 */
export const authnServerCookieSet = async ({
	c,
	key,
	name,
	value,
}: {
	c: Context;
	key: Uint8Array;
	name: AuthnCookieName;
	value: string;
}): Promise<boolean> => {
	const sealed = await authnCookieSeal({ key, name, value });
	// Both parts are ASCII, so characters are bytes.
	if (authnCookieNames[name].length + sealed.length > cookieBytesMax) {
		return false;
	}
	setCookie(c, authnCookieNames[name], sealed, authnCookieSettings[name]);
	return true;
};

/** Decrypts the named cookie of the request: `undefined` when it is absent, else what `authnCookieOpen` returns. */
export const authnServerCookieGet = async ({
	c,
	key,
	name,
}: {
	c: Context;
	key: Uint8Array;
	name: AuthnCookieName;
}): Promise<string | "invalid" | undefined> => {
	const sealed = getCookie(c, authnCookieNames[name]);
	return sealed === undefined
		? undefined
		: authnCookieOpen({ key, name, sealed });
};

/** Expires the named cookie at its own path. */
export const authnServerCookieClear = (
	c: Context,
	name: AuthnCookieName,
): void => {
	const { maxAge: _maxAge, ...settings } = authnCookieSettings[name];
	deleteCookie(c, authnCookieNames[name], settings);
};

/** Clears the access and refresh cookies: what ends a session on sign-out, refusal or oversize. */
export const authnServerCookieClearSession = (c: Context): void => {
	authnServerCookieClear(c, "access");
	authnServerCookieClear(c, "refresh");
};
