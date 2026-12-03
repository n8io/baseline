import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { envDevSecretIsRefused, envMemoryRefused } from "./env.ts";

// The file this test reads, so `pnpm test --changed` runs it when it changes.
import.meta.glob(["../.env.development"], { query: "?raw" });

describe("varlock setup file", () => {
	it("loads .env.test into process.env and ENV in this worker", async () => {
		const { ENV } = await import("./env.ts");
		expect(process.env["APP_ENV"]).toBe("test");
		expect(process.env["LOG_LEVEL"]).toBe("silent");
		expect(ENV.DATABASE_URL).toBe("memory://");
		expect(ENV.PORT).toBe(3000);
	});
});

describe("envMemoryRefused", () => {
	const memory = {
		AUTHN_ISSUER_URL: "memory://",
		DATABASE_URL: "memory://",
	};

	it.each(["development", "test"])("allows memory:// in %s", (appEnv) => {
		expect(envMemoryRefused({ ...memory, APP_ENV: appEnv })).toEqual([]);
	});

	it("refuses memory:// in production, naming each item", () => {
		expect(envMemoryRefused({ ...memory, APP_ENV: "production" })).toEqual([
			"DATABASE_URL",
			"AUTHN_ISSUER_URL",
		]);
	});

	it("accepts real URLs in production", () => {
		expect(
			envMemoryRefused({
				APP_ENV: "production",
				AUTHN_ISSUER_URL: "https://issuer.example.com",
				DATABASE_URL: "postgres://db.example.com/app",
			}),
		).toEqual([]);
	});
});

describe("envDevSecretIsRefused", () => {
	const devSecret =
		/^AUTHN_SECRET=(.+)$/m.exec(
			readFileSync(new URL("../.env.development", import.meta.url), "utf8"),
		)?.[1] ?? "";

	it("is the AUTHN_SECRET .env.development commits", () => {
		expect(devSecret).not.toBe("");
		expect(
			envDevSecretIsRefused({ APP_ENV: "production", AUTHN_SECRET: devSecret }),
		).toBe(true);
	});

	it.each(["development", "test"])("allows it in %s", (appEnv) => {
		expect(
			envDevSecretIsRefused({ APP_ENV: appEnv, AUTHN_SECRET: devSecret }),
		).toBe(false);
	});

	it("refuses it when APP_ENV is missing", () => {
		expect(envDevSecretIsRefused({ AUTHN_SECRET: devSecret })).toBe(true);
	});

	it("accepts another secret in production", () => {
		expect(
			envDevSecretIsRefused({ APP_ENV: "production", AUTHN_SECRET: "another" }),
		).toBe(false);
	});
});
