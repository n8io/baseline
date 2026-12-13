import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import type { AuthnOptions } from "./authn-types.ts";
import { authnVerifyAlgorithms, authnVerifyCreate } from "./authn-verify.ts";

const key = new Uint8Array(32).fill(3);
const issuer = "https://idp.test";

const optionsCreate = (
	overrides: Partial<AuthnOptions> = {},
): AuthnOptions => ({
	actorFromClaims: (claims) => ({
		id: String(claims["sub"]),
		kind: "user",
		scopes: [],
	}),
	audience: "api",
	clientId: "app",
	clientSecret: "secret",
	issuerUrl: issuer,
	origin: "https://app.test",
	secret: "unused",
	...overrides,
});

const verifyCreate = (
	options: AuthnOptions,
	extra: {
		algorithms?: readonly string[];
		now?: () => number;
		type?: string;
	} = {},
) =>
	authnVerifyCreate({
		algorithms: ["HS256"],
		issuer,
		jwks: async () => key,
		options,
		...extra,
	});

const tokenSign = ({
	audience = "api",
	header = {},
	claims = {},
	expiresAt = Math.floor(Date.now() / 1000) + 600,
}: {
	audience?: string;
	header?: Record<string, string>;
	claims?: Record<string, unknown>;
	expiresAt?: number | null;
} = {}) => {
	const jwt = new SignJWT(claims)
		.setProtectedHeader({ alg: "HS256", ...header })
		.setIssuer(issuer)
		.setSubject("user-1")
		.setAudience(audience);
	return (expiresAt === null ? jwt : jwt.setExpirationTime(expiresAt)).sign(
		key,
	);
};

describe("authnVerifyCreate", () => {
	it("accepts a token for the audience, with its Actor and expiry", async () => {
		const expiresAt = Math.floor(Date.now() / 1000) + 600;
		const verified = await verifyCreate(optionsCreate())(
			await tokenSign({ expiresAt }),
		);

		expect(verified).toStrictEqual({
			actor: { id: "user-1", kind: "user", scopes: [] },
			expiresAt: expiresAt * 1000,
			status: "valid",
		});
	});

	it("reports an expired token as expired", async () => {
		const verified = await verifyCreate(optionsCreate())(
			await tokenSign({ expiresAt: Math.floor(Date.now() / 1000) - 60 }),
		);

		expect(verified.status).toBe("expired");
	});

	it("refuses a token without an expiry", async () => {
		const verified = await verifyCreate(optionsCreate())(
			await tokenSign({ expiresAt: null }),
		);

		expect(verified.status).toBe("invalid");
	});

	it("refuses a token for another audience", async () => {
		const verified = await verifyCreate(optionsCreate())(
			await tokenSign({ audience: "someone-else" }),
		);

		expect(verified.status).toBe("invalid");
	});

	it("refuses a token whose claims do not map to an Actor, however the mapping fails", async () => {
		const thrown = await verifyCreate(
			optionsCreate({
				actorFromClaims: () => {
					throw new Error("no actor in these claims");
				},
			}),
		)(await tokenSign());
		const malformed = await verifyCreate(
			optionsCreate({ actorFromClaims: () => JSON.parse("{}") }),
		)(await tokenSign());

		expect(thrown.status).toBe("invalid");
		expect(malformed.status).toBe("invalid");
	});

	describe("with audienceClaim client_id", () => {
		const options = optionsCreate({ audienceClaim: "client_id" });

		it("checks client_id, not aud", async () => {
			const verified = await verifyCreate(options)(
				await tokenSign({ audience: "whatever", claims: { client_id: "api" } }),
			);

			expect(verified.status).toBe("valid");
		});

		it("refuses another client_id even when aud matches", async () => {
			const verified = await verifyCreate(options)(
				await tokenSign({ audience: "api", claims: { client_id: "other" } }),
			);

			expect(verified.status).toBe("invalid");
		});
	});

	it("refuses an HS256 token under the default algorithm allow-list", async () => {
		const verified = await verifyCreate(optionsCreate(), {
			algorithms: authnVerifyAlgorithms,
		})(await tokenSign());

		expect(verified.status).toBe("invalid");
	});

	it("accepts an HS256 token when the allow-list names it", async () => {
		const verified = await verifyCreate(optionsCreate(), {
			algorithms: ["HS256"],
		})(await tokenSign());

		expect(verified.status).toBe("valid");
	});

	describe("with a typ check", () => {
		const verify = verifyCreate(optionsCreate(), { type: "at+jwt" });

		it("accepts the expected typ", async () => {
			const verified = await verify(
				await tokenSign({ header: { typ: "at+jwt" } }),
			);

			expect(verified.status).toBe("valid");
		});

		it("refuses another typ", async () => {
			const verified = await verify(
				await tokenSign({ header: { typ: "JWT" } }),
			);

			expect(verified.status).toBe("invalid");
		});

		it("refuses a token with no typ", async () => {
			const verified = await verify(await tokenSign());

			expect(verified.status).toBe("invalid");
		});
	});

	it("accepts any typ when no typ check is set", async () => {
		const verified = await verifyCreate(optionsCreate())(
			await tokenSign({ header: { typ: "JWT" } }),
		);

		expect(verified.status).toBe("valid");
	});

	describe("with a fake clock", () => {
		const nowSeconds = 1_800_000_000;
		const verify = verifyCreate(optionsCreate(), {
			now: () => nowSeconds * 1000,
		});
		const tokenAt = (claims: Record<string, number>, expiresAt: number) =>
			tokenSign({ claims, expiresAt });

		it("accepts a token valid from 3 seconds in the future", async () => {
			const verified = await verify(
				await tokenAt({ nbf: nowSeconds + 3 }, nowSeconds + 600),
			);

			expect(verified.status).toBe("valid");
		});

		it("refuses a token valid from 10 seconds in the future", async () => {
			const verified = await verify(
				await tokenAt({ nbf: nowSeconds + 10 }, nowSeconds + 600),
			);

			expect(verified.status).toBe("invalid");
		});

		it("accepts a token that expired 3 seconds ago", async () => {
			const verified = await verify(await tokenAt({}, nowSeconds - 3));

			expect(verified.status).toBe("valid");
		});

		it("refuses a token that expired 10 seconds ago", async () => {
			const verified = await verify(await tokenAt({}, nowSeconds - 10));

			expect(verified.status).toBe("expired");
		});
	});
});
