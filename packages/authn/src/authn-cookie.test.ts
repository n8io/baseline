import { EncryptJWT } from "jose";
import { describe, expect, it } from "vitest";
import {
	authnCookieKey,
	authnCookieOpen,
	authnCookieSeal,
	authnCookieSettings,
} from "./authn-cookie.ts";
import { authnSecretKeyDerive } from "./authn-secret-key.ts";
import { authnTestSecret } from "./authn-test-helpers.ts";

const key = authnCookieKey(authnTestSecret);

describe("authnCookieSeal", () => {
	it("round-trips a value under its own name", async () => {
		const sealed = await authnCookieSeal({
			key,
			name: "flow",
			value: "flow-value",
		});

		expect(await authnCookieOpen({ key, name: "flow", sealed })).toBe(
			"flow-value",
		);
	});

	it("binds the cookie name, so another name refuses it", async () => {
		const sealed = await authnCookieSeal({
			key,
			name: "flow",
			value: "flow-value",
		});

		expect(await authnCookieOpen({ key, name: "refresh", sealed })).toBe(
			"invalid",
		);
	});

	it("refuses a value sealed with another secret", async () => {
		const sealed = await authnCookieSeal({
			key: authnCookieKey(Buffer.alloc(32, 9).toString("base64url")),
			name: "access",
			value: "token",
		});

		expect(await authnCookieOpen({ key, name: "access", sealed })).toBe(
			"invalid",
		);
	});
});

describe("authnCookieOpen", () => {
	const seal = ({
		audience,
		expiresAt = "30d",
		payload,
	}: {
		audience: string;
		expiresAt?: number | string;
		payload: Record<string, unknown>;
	}) =>
		new EncryptJWT(payload)
			.setProtectedHeader({ alg: "dir", enc: "A256GCM" })
			.setAudience(audience)
			.setExpirationTime(expiresAt)
			.encrypt(key);

	it("opens a value sealed for its cookie name", async () => {
		const sealed = await seal({ audience: "access", payload: { v: "token" } });

		expect(await authnCookieOpen({ key, name: "access", sealed })).toBe(
			"token",
		);
	});

	it("answers invalid for a sealed value that is not a string", async () => {
		const sealed = await seal({ audience: "access", payload: { v: 5 } });

		expect(await authnCookieOpen({ key, name: "access", sealed })).toBe(
			"invalid",
		);
	});

	it("answers invalid for a value sealed for another cookie name", async () => {
		const sealed = await seal({ audience: "refresh", payload: { v: "token" } });

		expect(await authnCookieOpen({ key, name: "access", sealed })).toBe(
			"invalid",
		);
	});

	it("answers invalid for an expired value", async () => {
		const sealed = await seal({
			audience: "access",
			expiresAt: Math.floor(Date.now() / 1000) - 60,
			payload: { v: "token" },
		});

		expect(await authnCookieOpen({ key, name: "access", sealed })).toBe(
			"invalid",
		);
	});

	it("answers invalid for text that is not a sealed value", async () => {
		expect(
			await authnCookieOpen({ key, name: "access", sealed: "garbage" }),
		).toBe("invalid");
	});

	it("derives its key from the secret under the cookie info", () => {
		expect(authnCookieKey(authnTestSecret)).toStrictEqual(
			authnSecretKeyDerive({
				info: "baseline-authn cookie",
				secret: authnTestSecret,
			}),
		);
	});
});

describe("authnCookieSettings", () => {
	it("keeps every cookie HttpOnly, Secure and SameSite=Lax, each at its own path and lifetime", () => {
		const flags = { httpOnly: true, sameSite: "Lax", secure: true };

		expect(authnCookieSettings).toStrictEqual({
			access: { ...flags, maxAge: 2_592_000, path: "/" },
			flow: { ...flags, maxAge: 600, path: "/auth/callback" },
			refresh: { ...flags, maxAge: 2_592_000, path: "/auth" },
			signedOut: { ...flags, maxAge: 2_592_000, path: "/auth" },
		});
	});
});
