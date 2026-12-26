/** No signed-in Actor where a Use case needs one. `httpErrorHandle` answers 401 `AuthnRequired`. */
export class AuthnRequiredError extends Error {
	readonly type = "AuthnRequired";
	readonly httpStatus = 401;
	override readonly name = "AuthnRequiredError";
}

/** A bearer token was present but is not valid. `httpErrorHandle` answers 401 `AuthnInvalid`. */
export class AuthnInvalidError extends Error {
	readonly type = "AuthnInvalid";
	readonly httpStatus = 401;
	override readonly name = "AuthnInvalidError";
}

/** A bearer token is valid, but the app's `actorLookup` turned its Actor away. `httpErrorHandle` answers 403 `AuthnRefused`. */
export class AuthnRefusedError extends Error {
	readonly type = "AuthnRefused";
	readonly httpStatus = 403;
	override readonly name = "AuthnRefusedError";
}
