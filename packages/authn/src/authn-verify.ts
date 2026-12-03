import { errors, type JWTPayload, type JWTVerifyGetKey, jwtVerify } from "jose";
import type { Actor } from "./actor.ts";
import { actorSchema } from "./actor-schema.ts";
import { authnErrorIsToken } from "./authn-error-is-token.ts";
import type { AuthnOptions, AuthnState } from "./authn-types.ts";

// `actorFromClaims` is the Project's pure mapping; a throw means the claims are not an Actor.
const authnActorFrom = (
	options: AuthnOptions,
	payload: JWTPayload,
): Actor | undefined => {
	try {
		return actorSchema.safeParse(options.actorFromClaims(payload)).data;
	} catch {
		return undefined;
	}
};

/** The signature algorithms an OIDC access token may use unless `accessTokenAlgorithms` says otherwise: asymmetric only, so a token signed with a shared secret never verifies against a key set. */
export const authnVerifyAlgorithms: readonly string[] = [
	"RS256",
	"PS256",
	"ES256",
	"EdDSA",
];

// Seconds of clock drift between the provider and this process that `exp` and `nbf` forgive.
const clockToleranceSeconds = 5;

export const authnVerifyCreate =
	({
		algorithms,
		issuer,
		jwks,
		now = null,
		options,
		type = null,
	}: {
		algorithms: readonly string[];
		issuer: string;
		jwks: JWTVerifyGetKey;
		now?: (() => number) | null;
		options: AuthnOptions;
		type?: string | null;
	}): AuthnState["verify"] =>
	async (accessToken) => {
		let payload: JWTPayload;
		try {
			({ payload } = await jwtVerify(accessToken, jwks, {
				algorithms: [...algorithms],
				clockTolerance: clockToleranceSeconds,
				...(now === null ? {} : { currentDate: new Date(now()) }),
				issuer,
				requiredClaims: ["exp"],
				...(type === null ? {} : { typ: type }),
				...(options.audienceClaim === "client_id"
					? {}
					: { audience: options.audience }),
			}));
		} catch (error) {
			if (error instanceof errors.JWTExpired) return { status: "expired" };
			if (authnErrorIsToken(error)) return { status: "invalid" };
			throw error;
		}
		if (
			options.audienceClaim === "client_id" &&
			payload["client_id"] !== options.audience
		) {
			return { status: "invalid" };
		}
		const actor = authnActorFrom(options, payload);
		if (actor === undefined) return { status: "invalid" };
		return {
			actor,
			expiresAt: (payload.exp ?? 0) * 1000,
			status: "valid",
		};
	};
