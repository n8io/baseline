import { createLocalJWKSet, errors, exportJWK, generateKeyPair } from "jose";
import { beforeEach, describe, expect, it } from "vitest";
import { authnJwksStaleCreate } from "./authn-jwks.ts";

const minuteMs = 60_000;
const hourMs = 60 * minuteMs;

let clock = 0;
let outage = false;
const warnings: { unlogged: number }[] = [];
let attempts = 0;
let jwks: { keys: Record<string, unknown>[] } | undefined;
let header: { alg: string; kid: string } = { alg: "RS256", kid: "k1" };

// Stands in for jose's remote set: `jwks()` is what it last loaded, and it throws while "down".
const remote = Object.assign(
	async (...args: Parameters<ReturnType<typeof authnJwksStaleCreate>>) => {
		attempts += 1;
		if (outage) throw new errors.JOSEError("Expected 200 OK");
		return createLocalJWKSet(jwks as never)(...args);
	},
	{ jwks: () => structuredClone(jwks) as never },
);

const verifier = () =>
	authnJwksStaleCreate({
		logger: {
			warn: (fields: Record<string, unknown>) => {
				warnings.push({ unlogged: fields["unlogged"] as number });
			},
		},
		now: () => clock,
		remote,
	});

beforeEach(async () => {
	clock = 0;
	outage = false;
	warnings.length = 0;
	attempts = 0;
	header = { alg: "RS256", kid: "k1" };
	const { publicKey } = await generateKeyPair("RS256");
	jwks = {
		keys: [{ ...(await exportJWK(publicKey)), alg: "RS256", kid: "k1" }],
	};
});

describe("authnJwksStaleCreate", () => {
	it("serves the last good keys while the key set will not load", async () => {
		const getKey = verifier();
		await getKey(header, { payload: "", signature: "" } as never);
		outage = true;
		clock += 11 * minuteMs;

		expect(
			await getKey(header, { payload: "", signature: "" } as never),
		).toBeDefined();
	});

	it("fails as an outage when no key set ever loaded", async () => {
		outage = true;
		jwks = undefined;

		await expect(verifier()(header, {} as never)).rejects.toThrow(
			"Expected 200 OK",
		);
	});

	it("fails as an outage once the last good keys are over 24 hours old", async () => {
		const getKey = verifier();
		await getKey(header, {} as never);
		outage = true;
		clock += 24 * hourMs + 1;

		await expect(getKey(header, {} as never)).rejects.toThrow(
			"Expected 200 OK",
		);
	});

	it("serves them at exactly 24 hours", async () => {
		const getKey = verifier();
		await getKey(header, {} as never);
		outage = true;
		clock += 24 * hourMs;

		expect(await getKey(header, {} as never)).toBeDefined();
	});

	it("reports an unknown kid as the outage, not an invalid token, while it lasts", async () => {
		const getKey = verifier();
		await getKey(header, {} as never);
		outage = true;
		clock += 11 * minuteMs;

		await expect(
			getKey({ alg: "RS256", kid: "rotated" }, {} as never),
		).rejects.toThrow("Expected 200 OK");
	});

	it("never falls back on a token error", async () => {
		let tokenWrong = false;
		const getKey = authnJwksStaleCreate({
			now: () => clock,
			remote: Object.assign(
				async (
					...args: Parameters<ReturnType<typeof authnJwksStaleCreate>>
				) => {
					if (tokenWrong) throw new errors.JWSSignatureVerificationFailed();
					return createLocalJWKSet(jwks as never)(...args);
				},
				{ jwks: () => jwks as never },
			),
		});
		await getKey(header, {} as never);
		tokenWrong = true;

		await expect(getKey(header, {} as never)).rejects.toBeInstanceOf(
			errors.JWSSignatureVerificationFailed,
		);
	});

	it("asks the provider again only every 30 s, and warns once per window", async () => {
		const getKey = verifier();
		await getKey(header, {} as never);
		outage = true;
		attempts = 0;
		clock += 11 * minuteMs;
		await getKey(header, {} as never);
		await getKey(header, {} as never);
		clock += 29_000;
		await getKey(header, {} as never);

		expect(attempts).toBe(1);
		expect(warnings).toHaveLength(1);

		clock += 1_000;
		await getKey(header, {} as never);

		expect(attempts).toBe(2);
		expect(warnings).toEqual([{ unlogged: 0 }, { unlogged: 0 }]);
	});

	it("uses the provider again once it answers", async () => {
		const getKey = verifier();
		await getKey(header, {} as never);
		outage = true;
		clock += 11 * minuteMs;
		await getKey(header, {} as never);
		outage = false;
		clock += 30_000;
		attempts = 0;
		await getKey(header, {} as never);
		await getKey(header, {} as never);

		expect(attempts).toBe(2);
	});
});
