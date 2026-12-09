import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	envDevSecretIsRefused,
	envMemoryRefused,
	envTlsRefused,
} from "./env.ts";

// A database URL with its query pairs set, in order, through the URL API.
const urlWithQuery = (base: string, pairs: [string, string][]): string => {
	const url = new URL(base);
	for (const [name, value] of pairs) url.searchParams.append(name, value);
	return url.href;
};

// The file this test reads, so `pnpm test --changed` runs it when it changes.
import.meta.glob(["../.env.test"], { query: "?raw" });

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
			readFileSync(new URL("../.env.test", import.meta.url), "utf8"),
		)?.[1] ?? "";

	it("is the AUTHN_SECRET .env.test commits", () => {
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

describe("envTlsRefused", () => {
	const plain = {
		APP_ENV: "production",
		DATABASE_MIGRATE_URL: "postgres://db.example.com/app",
		DATABASE_URL: "postgres://db.example.com/app?sslmode=prefer",
	};

	it("refuses each URL without TLS in production, naming it", () => {
		expect(envTlsRefused(plain)).toEqual([
			"DATABASE_URL",
			"DATABASE_MIGRATE_URL",
		]);
	});

	// piece-start: redis
	it("refuses redis:// in production", () => {
		expect(
			envTlsRefused({
				APP_ENV: "production",
				CACHE_URL: "redis://cache.example.com:6379",
			}),
		).toEqual(["CACHE_URL"]);
	});
	// piece-end: redis

	it.each(["require", "verify-ca", "verify-full"])(
		"accepts sslmode=%s in either position",
		(mode) => {
			expect(
				envTlsRefused({
					APP_ENV: "production",
					DATABASE_MIGRATE_URL: urlWithQuery("postgres://db/app", [
						["sslmode", mode],
						["application_name", "x"],
					]),
					DATABASE_URL: urlWithQuery("postgresql://db/app", [
						["connect_timeout", "5"],
						["sslmode", mode],
					]),
				}),
			).toEqual([]);
		},
	);

	it.each(["disable", "allow", "prefer", "verify-none", "required"])(
		"refuses sslmode=%s",
		(mode) => {
			expect(
				envTlsRefused({
					APP_ENV: "production",
					DATABASE_URL: urlWithQuery("postgres://db/app", [["sslmode", mode]]),
				}),
			).toEqual(["DATABASE_URL"]);
		},
	);

	it("accepts rediss://", () => {
		expect(
			envTlsRefused({
				APP_ENV: "production",
				CACHE_URL: "rediss://cache.example.com:6380",
			}),
		).toEqual([]);
	});

	it("skips a URL that is not set", () => {
		expect(envTlsRefused({ APP_ENV: "production" })).toEqual([]);
	});

	it("leaves memory:// to envMemoryRefused", () => {
		expect(
			envTlsRefused({
				APP_ENV: "production",
				CACHE_URL: "memory://",
				DATABASE_URL: "memory://",
			}),
		).toEqual([]);
	});

	it.each(["development", "test"])("allows plain URLs in %s", (appEnv) => {
		expect(envTlsRefused({ ...plain, APP_ENV: appEnv })).toEqual([]);
	});

	it("allows plain URLs in production when NETWORK_TLS_REQUIRED is false", () => {
		expect(envTlsRefused({ ...plain, NETWORK_TLS_REQUIRED: false })).toEqual(
			[],
		);
	});
});
