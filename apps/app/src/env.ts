import { ENV } from "varlock/env";

// development and test may use memory adapters and committed values; production never does.
const appEnvLocalIs = (appEnv: string | undefined): boolean =>
	appEnv === "development" || appEnv === "test";
export const envLocal = appEnvLocalIs(ENV.APP_ENV);

// The one rule varlock can't express: memory:// only where APP_ENV is development or test.
const memoryNames = [
	"DATABASE_URL",
	// piece-start: redis
	"CACHE_URL",
	// piece-end: redis
	"AUTHN_ISSUER_URL",
] as const;

// The names that hold memory:// where that is refused.
export const envMemoryRefused = (
	env: Partial<Record<(typeof memoryNames)[number] | "APP_ENV", string>>,
): string[] =>
	appEnvLocalIs(env.APP_ENV)
		? []
		: memoryNames.filter((name) => env[name] === "memory://");

// The AUTHN_SECRET .env.test commits, the same in every Project: anyone who reads this repository knows
// it. (A Project's .env.development gets its own at app-create, so it is not listed here.)
const devAuthnSecret = "jUu2hFjuWWolGyWs2mQxArUaISmTrSlPtXwF7PtYmzc";

// Whether the committed dev AUTHN_SECRET is set where it is refused: any APP_ENV but development and test.
export const envDevSecretIsRefused = (
	env: Partial<Record<"AUTHN_SECRET" | "APP_ENV", string>>,
): boolean =>
	!appEnvLocalIs(env.APP_ENV) && env.AUTHN_SECRET === devAuthnSecret;

// Postgres encrypts only with one of these sslmode values; the rest (disable, allow, prefer, verify-none) can send in the clear.
const postgresTlsPattern =
	/[?&]sslmode=(?:require|verify-ca|verify-full)(?:&|$)/;

// The names that hold a connection URL without TLS where APP_ENV is production, unless NETWORK_TLS_REQUIRED is false (a private network, such as a sidecar).
export const envTlsRefused = (
	env: Partial<
		Record<
			"DATABASE_URL" | "DATABASE_MIGRATE_URL" | "CACHE_URL" | "APP_ENV",
			string
		>
	> & { NETWORK_TLS_REQUIRED?: boolean },
): string[] =>
	env.APP_ENV !== "production" || env.NETWORK_TLS_REQUIRED === false
		? []
		: [
				...(["DATABASE_URL", "DATABASE_MIGRATE_URL"] as const).filter(
					(name) =>
						env[name] !== undefined &&
						env[name] !== "memory://" &&
						!postgresTlsPattern.test(env[name]),
				),
				// piece-start: redis
				...(env.CACHE_URL !== undefined &&
				env.CACHE_URL !== "memory://" &&
				!env.CACHE_URL.startsWith("rediss://")
					? ["CACHE_URL"]
					: []),
				// piece-end: redis
			];

const memoryRefused = envMemoryRefused(ENV);
if (memoryRefused.length > 0) {
	throw new Error(
		`memory:// is allowed only in development and test: ${memoryRefused.join(", ")}`,
	);
}

const tlsRefused = envTlsRefused(ENV);
if (tlsRefused.length > 0) {
	throw new Error(
		`production needs TLS (sslmode=require, verify-ca or verify-full; rediss://), or NETWORK_TLS_REQUIRED=false on a private network: ${tlsRefused.join(", ")}`,
	);
}

if (envDevSecretIsRefused(ENV)) {
	throw new Error(
		"AUTHN_SECRET is the committed dev value, which is allowed only in development and test",
	);
}

export { ENV };
