import { sharedWarnThrottle } from "@n8io/baseline-shared";
import {
	createLocalJWKSet,
	errors,
	type JSONWebKeySet,
	type JWTVerifyGetKey,
} from "jose";
import { authnErrorIsToken } from "./authn-error-is-token.ts";
import type { AuthnLogger } from "./authn-types.ts";

const hourMs = 3_600_000;
const authnJwksMaxStaleMs = 24 * hourMs;
const authnJwksRetryMs = 30_000;
const authnJwksWarnIntervalMs = 30_000;

/**
 * Wraps the remote key set so an IdP outage does not sign everyone out. jose refetches the keys
 * before every verify once they are 10 minutes old and throws when that fails, although the keys
 * it holds have not changed. On such a failure (never a token error) this verifies against the
 * last good keys, for up to 24 hours after the last good fetch, and tries the IdP again at most
 * every 30 s so requests do not each wait out the fetch timeout. With no last good keys, or ones
 * too old, or a `kid` they lack, it throws the outage as before.
 */
export const authnJwksStaleCreate = ({
	logger,
	now = Date.now,
	remote,
}: {
	logger?: AuthnLogger | undefined;
	now?: () => number;
	remote: JWTVerifyGetKey & { jwks: () => JSONWebKeySet | undefined };
}): JWTVerifyGetKey => {
	const warnThrottled = sharedWarnThrottle({
		intervalMs: authnJwksWarnIntervalMs,
		now,
	});
	let lastGoodAt: number | undefined;
	let retryAt = Number.NEGATIVE_INFINITY;
	let outage: unknown;
	let local: { get: JWTVerifyGetKey; json: string } | undefined;

	const fallback: JWTVerifyGetKey = async (header, token) => {
		const keys = remote.jwks();
		if (
			lastGoodAt === undefined ||
			now() - lastGoodAt > authnJwksMaxStaleMs ||
			keys === undefined
		) {
			throw outage;
		}
		// jose hands back a fresh copy on every call, so the memo compares content, not identity.
		const json = JSON.stringify(keys);
		// mutates: the memo of the local set built from the last good keys
		if (local?.json !== json) local = { get: createLocalJWKSet(keys), json };
		try {
			return await local.get(header, token);
		} catch (error) {
			// The IdP may have rotated to a key we never saw: unknown, not invalid, while it is down.
			if (error instanceof errors.JWKSNoMatchingKey) throw outage;
			throw error;
		}
	};

	return async (header, token) => {
		if (now() >= retryAt) {
			try {
				const key = await remote(header, token);
				lastGoodAt = now();
				return key;
			} catch (error) {
				if (authnErrorIsToken(error)) throw error;
				outage = error;
				retryAt = now() + authnJwksRetryMs;
				warnThrottled((unlogged) => {
					logger?.warn(
						{ err: error, unlogged },
						"JWKS fetch failed; verifying with the last good keys",
					);
				});
			}
		}
		return fallback(header, token);
	};
};
