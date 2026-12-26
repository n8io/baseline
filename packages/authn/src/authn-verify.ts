import {
	errors,
	type JWTPayload,
	type JWTVerifyGetKey,
	type JWTVerifyOptions,
	jwtVerify,
} from "jose";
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

// Unlike a claims mapping, a lookup reads a store: its throw is an outage, never a bad token.
const authnActorLookup = async ({
	issuer,
	options,
	payload,
}: {
	issuer: string;
	options: AuthnOptions;
	payload: JWTPayload;
}): Promise<Actor | { refused: string } | undefined> => {
	const actor = authnActorFrom(options, payload);
	if (actor === undefined || options.actorLookup == null) return actor;
	const found = await options.actorLookup({ actor, claims: payload, issuer });
	return "refused" in found ? found : actorSchema.parse(found);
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

const jwtOptionsCreate = ({
	algorithms,
	issuer,
	now,
	options,
	type,
}: {
	algorithms: readonly string[];
	issuer: string;
	now: (() => number) | null;
	options: AuthnOptions;
	type: string | null;
}): JWTVerifyOptions => ({
	algorithms: [...algorithms],
	clockTolerance: clockToleranceSeconds,
	...(now === null ? {} : { currentDate: new Date(now()) }),
	issuer,
	requiredClaims: ["exp"],
	...(type === null ? {} : { typ: type }),
	...(options.audienceClaim === "client_id"
		? {}
		: { audience: options.audience }),
});

// The verified payload, or the status a token error stands for; anything else is an outage and throws.
const payloadVerify = async ({
	accessToken,
	jwks,
	jwtOptions,
}: {
	accessToken: string;
	jwks: JWTVerifyGetKey;
	jwtOptions: JWTVerifyOptions;
}): Promise<JWTPayload | { status: "expired" | "invalid" }> => {
	try {
		return (await jwtVerify(accessToken, jwks, jwtOptions)).payload;
	} catch (error) {
		if (error instanceof errors.JWTExpired) return { status: "expired" };
		if (authnErrorIsToken(error)) return { status: "invalid" };
		throw error;
	}
};

const statusIs = (
	result: JWTPayload | { status: "expired" | "invalid" },
): result is { status: "expired" | "invalid" } =>
	result["status"] === "expired" || result["status"] === "invalid";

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
		const payload = await payloadVerify({
			accessToken,
			jwks,
			jwtOptions: jwtOptionsCreate({ algorithms, issuer, now, options, type }),
		});
		if (statusIs(payload)) return payload;
		if (
			options.audienceClaim === "client_id" &&
			payload["client_id"] !== options.audience
		) {
			return { status: "invalid" };
		}
		const actor = await authnActorLookup({ issuer, options, payload });
		if (actor === undefined) return { status: "invalid" };
		if ("refused" in actor) return { reason: actor.refused, status: "refused" };
		return {
			actor,
			expiresAt: (payload.exp ?? 0) * 1000,
			status: "valid",
		};
	};
