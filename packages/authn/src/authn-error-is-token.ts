import { errors } from "jose";

// What jose throws for a token that is wrong in itself. Anything else, such as a JWKS fetch that
// fails, times out, answers non-200 or returns a bad key set, is an outage (500), never a reason
// to treat a caller as signed out.
const tokenErrors = [
	errors.JWTClaimValidationFailed,
	errors.JWTInvalid,
	errors.JWSInvalid,
	errors.JWSSignatureVerificationFailed,
	errors.JOSEAlgNotAllowed,
	errors.JOSENotSupported,
	errors.JWKSNoMatchingKey,
	errors.JWKSMultipleMatchingKeys,
];

export const authnErrorIsToken = (error: unknown): boolean =>
	tokenErrors.some((tokenError) => error instanceof tokenError);
