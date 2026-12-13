import { describe, expect, it } from "vitest";
import { authnState } from "./authn-state.ts";
import { authnTestMemoryOptions } from "./authn-test-helpers.ts";
import { type Actor, authnCreate } from "./index.ts";

const verify = async (
	options: Partial<typeof authnTestMemoryOptions>,
	actor: Actor = { id: "dev-user", kind: "user", scopes: [] },
) => {
	const authn = authnState(
		await authnCreate({ ...authnTestMemoryOptions, ...options }),
		"authnTest",
	);
	if (authn.issuer.kind !== "memory") throw new Error("memory issuer expected");
	const { accessToken } = await authn.issuer.tokensCreate(actor);
	return authn.verify(accessToken);
};

describe("authnCreate", () => {
	it("makes the only Authn the other functions accept", () => {
		expect(() =>
			authnState(JSON.parse("{}"), "authnServerRoutesCreate"),
		).toThrow(
			new TypeError(
				"authnServerRoutesCreate: authn must come from authnCreate",
			),
		);
	});

	it("refuses a secret that decodes to fewer than 32 bytes", async () => {
		await expect(
			authnCreate({
				...authnTestMemoryOptions,
				secret: Buffer.alloc(31).toString("base64url"),
			}),
		).rejects.toThrow(/at least 32 bytes/);
	});

	it("refuses a secret that is not base64url", async () => {
		await expect(
			authnCreate({
				...authnTestMemoryOptions,
				secret: `${"a".repeat(60)}+/=`,
			}),
		).rejects.toThrow(/base64url/);
	});

	it("accepts a 32-byte base64url secret", async () => {
		const authn = authnState(
			await authnCreate(authnTestMemoryOptions),
			"authnTest",
		);

		expect(authn.issuer.kind).toBe("memory");
	});

	it("refuses memory:// without memoryIssuerAllowed", async () => {
		const { memoryIssuerAllowed, ...options } = authnTestMemoryOptions;

		await expect(authnCreate(options)).rejects.toThrow(
			"pass memoryIssuerAllowed: true",
		);
	});

	it("refuses memory:// when memoryIssuerAllowed is false", async () => {
		await expect(
			authnCreate({ ...authnTestMemoryOptions, memoryIssuerAllowed: false }),
		).rejects.toThrow("pass memoryIssuerAllowed: true");
	});

	it.each([
		"app.test",
		"ftp://app.test",
		"https://app.test/path",
		"https://app.test/",
	])("refuses the origin %s, naming what a valid one is", async (origin) => {
		await expect(
			authnCreate({ ...authnTestMemoryOptions, origin }),
		).rejects.toThrow("origin must be an http(s) origin with no path");
	});

	it("refuses an audienceClaim that is neither aud nor client_id", async () => {
		await expect(
			authnCreate({
				...authnTestMemoryOptions,
				...Object.fromEntries([["audienceClaim", "clientId"]]),
			}),
		).rejects.toThrow(
			'authnCreate: audienceClaim must be "aud" or "client_id", found "clientId"',
		);
	});

	it("refuses an empty accessTokenAlgorithms", async () => {
		await expect(
			authnCreate({ ...authnTestMemoryOptions, accessTokenAlgorithms: [] }),
		).rejects.toThrow(
			"authnCreate: accessTokenAlgorithms must name at least one algorithm, found []",
		);
	});

	it("refuses an empty accessTokenType", async () => {
		await expect(
			authnCreate({ ...authnTestMemoryOptions, accessTokenType: "" }),
		).rejects.toThrow(
			'authnCreate: accessTokenType must not be empty, found ""',
		);
	});

	it.each([null, "aud", "client_id"] as const)(
		"accepts audienceClaim %s",
		async (audienceClaim) => {
			await expect(
				authnCreate({ ...authnTestMemoryOptions, audienceClaim }),
			).resolves.toBeDefined();
		},
	);

	it.each(["http://idp.test", "postgres://idp.test", "idp.test"])(
		"refuses the issuer URL %s, naming the valid schemes",
		async (issuerUrl) => {
			await expect(
				authnCreate({ ...authnTestMemoryOptions, issuerUrl }),
			).rejects.toThrow("issuerUrl must start with https:// or be memory://");
		},
	);
});

describe("the verifier", () => {
	it("accepts a memory token and returns its actor and expiry", async () => {
		const verified = await verify({});

		expect(verified).toMatchObject({
			actor: { id: "dev-user", kind: "user", scopes: [] },
			status: "valid",
		});
	});

	it("checks the audience", async () => {
		const authn = authnState(
			await authnCreate(authnTestMemoryOptions),
			"authnTest",
		);
		const other = authnState(
			await authnCreate({ ...authnTestMemoryOptions, audience: "other" }),
			"authnTest",
		);
		if (other.issuer.kind !== "memory")
			throw new Error("memory issuer expected");
		const { accessToken } = await other.issuer.tokensCreate({
			id: "dev-user",
			kind: "user",
			scopes: [],
		});

		expect(await authn.verify(accessToken)).toStrictEqual({
			status: "invalid",
		});
	});

	it("checks client_id instead of aud when audienceClaim is client_id", async () => {
		expect(
			await verify({ audienceClaim: "client_id", audience: "dev" }),
		).toMatchObject({ status: "valid" });
		expect(
			await verify({
				audienceClaim: "client_id",
				audience: "dev",
				clientId: "other",
			}),
		).toStrictEqual({ status: "invalid" });
	});

	it("treats claims actorFromClaims cannot map to an Actor as invalid", async () => {
		expect(
			await verify({
				actorFromClaims: () => ({ id: "", kind: "user", scopes: [] }),
			}),
		).toStrictEqual({ status: "invalid" });
	});

	it("treats claims that make actorFromClaims throw as invalid, not a 500", async () => {
		expect(
			await verify({
				actorFromClaims: () => {
					throw new TypeError("no sub");
				},
			}),
		).toStrictEqual({ status: "invalid" });
	});

	it("never accepts a memory refresh token as an access token", async () => {
		const authn = authnState(
			await authnCreate(authnTestMemoryOptions),
			"authnTest",
		);
		if (authn.issuer.kind !== "memory")
			throw new Error("memory issuer expected");
		const { refreshToken } = await authn.issuer.tokensCreate({
			id: "dev-user",
			kind: "user",
			scopes: [],
		});

		expect(await authn.verify(refreshToken ?? "")).toStrictEqual({
			status: "invalid",
		});
	});
});
