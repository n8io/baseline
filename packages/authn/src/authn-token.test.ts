import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { authnTokenExpiresAt } from "./authn-token.ts";

const key = new Uint8Array(32);

describe("authnTokenExpiresAt", () => {
	it("reads exp in epoch ms without verifying", async () => {
		const token = await new SignJWT({})
			.setProtectedHeader({ alg: "HS256" })
			.setExpirationTime(1_900_000_000)
			.sign(key);

		expect(authnTokenExpiresAt(token)).toBe(1_900_000_000_000);
	});

	it("answers undefined for a token without exp", async () => {
		const token = await new SignJWT({})
			.setProtectedHeader({ alg: "HS256" })
			.sign(key);

		expect(authnTokenExpiresAt(token)).toBeUndefined();
	});

	it.each(["", "not-a-token", "a.b.c"])("answers undefined for %j", (token) => {
		expect(authnTokenExpiresAt(token)).toBeUndefined();
	});
});
