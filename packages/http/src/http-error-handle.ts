import { STATUS_CODES } from "node:http";
import type { Logger } from "@n8io/baseline-logger";
import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { httpLoggerDefault as logger } from "./http-logger-default.ts";
import { httpProblemCreate, httpProblemHeaders } from "./http-problem.ts";
import { httpRoutePath } from "./http-route-path.ts";

type HttpStatusError = { httpStatus: ContentfulStatusCode; type: string };

// Only shared Packages throw errors that carry an `httpStatus` (authn's 401s).
const httpStatusErrorIs = (error: unknown): error is HttpStatusError => {
	if (typeof error !== "object" || error === null) return false;
	if (!("httpStatus" in error && "type" in error)) return false;
	const { httpStatus, type } = error;
	return (
		typeof httpStatus === "number" &&
		httpStatus >= 400 &&
		httpStatus <= 499 &&
		typeof type === "string"
	);
};

// Hono and its middleware throw 4xx HTTPExceptions for requests they refuse: 400 for a body
// that is not JSON, 415 for a wrong Content-Type, 413 for a body over `bodyLimit`.
const httpException4xxIs = (
	error: unknown,
): error is HTTPException & { status: ContentfulStatusCode } =>
	error instanceof HTTPException && error.status >= 400 && error.status <= 499;

// 400 is ValidationFailed; any other status's code is its reason phrase in PascalCase
// (415 UnsupportedMediaType, 413 PayloadTooLarge).
const httpExceptionCode = (status: number): string =>
	status === 400
		? "ValidationFailed"
		: (STATUS_CODES[status] ?? "Client Error")
				.replaceAll("'", "")
				.split(/[^A-Za-z]+/)
				.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
				.join("");

// RFC 9110 15.5.2: every 401 carries a challenge. A bearer token that failed verification adds
// RFC 6750 3's `invalid_token`.
const httpChallenge = (type: string): Record<string, string> => ({
	"WWW-Authenticate":
		type === "AuthnInvalid" ? 'Bearer error="invalid_token"' : "Bearer",
});

/** What `httpErrorHandleCreate` takes. */
export type HttpErrorHandleOptions = {
	/** Where a 500 is logged. `null` means the one `logger`. */
	logger?: Pick<Logger, "error"> | null;
};

/** `httpErrorHandle` with its logger given, for a test that records what is logged. */
export const httpErrorHandleCreate = (
	options: HttpErrorHandleOptions = {},
): ErrorHandler => {
	const log = options.logger ?? logger();
	return (error, c) => {
		if (httpStatusErrorIs(error)) {
			return c.json(
				httpProblemCreate(error.httpStatus, error.type),
				error.httpStatus,
				error.httpStatus === 401
					? { ...httpProblemHeaders, ...httpChallenge(error.type) }
					: httpProblemHeaders,
			);
		}
		if (httpException4xxIs(error)) {
			return c.json(
				httpProblemCreate(error.status, httpExceptionCode(error.status)),
				error.status,
				httpProblemHeaders,
			);
		}
		log.error(
			{
				err: error,
				"http.response.status_code": 500,
				"http.route": httpRoutePath(c),
			},
			"Request failed; answered 500 InternalError",
		);
		return c.json(
			httpProblemCreate(500, "InternalError"),
			500,
			httpProblemHeaders,
		);
	};
};

/** `app.onError`: answers a thrown 4xx Package error or Hono HTTPException with its status, anything else with a logged 500. */
export const httpErrorHandle: ErrorHandler = httpErrorHandleCreate();
