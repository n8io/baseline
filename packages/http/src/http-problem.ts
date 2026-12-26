import { STATUS_CODES } from "node:http";
import { z } from "@hono/zod-openapi";
import { trace } from "@opentelemetry/api";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** Maps every error `type` of a bounded context to the HTTP status it answers with. */
export type HttpErrorStatus<E extends { type: string }> = Record<
	E["type"],
	ContentfulStatusCode
>;

/**
 * An RFC 9457 problem details body. Never carries text from an error message or from input.
 * `type` is a URI: `about:blank` when `code` adds nothing to the status, otherwise the URN
 * `urn:baseline:problem:<kebab-code>`. `instance` is a URI that identifies this occurrence, the URN
 * `urn:baseline:trace:<traceId>`; it is absent when nothing traces the request. `code` is an
 * extension member: the stable tag the SDK and CLI read.
 * `traceId` is the request's trace: a caller reports it, and it finds the request's spans and
 * logs (`trace_id`). It is absent only when nothing traces the request.
 */
export type HttpProblem = {
	type: string;
	status: number;
	title: string;
	instance?: string;
	code: string;
	traceId?: string;
	errors?: readonly { pointer: string; detail: string }[];
};

/** The `Content-Type` of every problem body: `application/problem+json`. */
export const httpProblemHeaders: {
	"Content-Type": "application/problem+json";
} = {
	"Content-Type": "application/problem+json",
};

// The members a problem body sets itself, which an extension never replaces or adds when untraced.
const httpProblemStandardMembers: ReadonlySet<string> = new Set([
	"code",
	"instance",
	"status",
	"title",
	"traceId",
	"type",
]);

const httpLetters = (text: string): string =>
	text.replaceAll(/[^A-Za-z]+/g, "").toLowerCase();

// RFC 9457 4.2.1: `about:blank` says the problem has no meaning beyond its status.
const httpProblemType = (status: number, code: string): string =>
	httpLetters(code) === httpLetters(STATUS_CODES[status] ?? "")
		? "about:blank"
		: `urn:baseline:problem:${code.replaceAll(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}`;

const httpTraceIdActive = (): string | undefined => {
	const spanContext = trace.getActiveSpan()?.spanContext();
	return spanContext !== undefined && trace.isSpanContextValid(spanContext)
		? spanContext.traceId
		: undefined;
};

/**
 * The problem body for `status` with `code`, carrying the active trace id when there is one, for an
 * answer that is not a business error (validation, CSRF, not found). `extensions` adds a Project's
 * own members (RFC 9457 3.2); a standard member always wins over one of the same name. For this
 * Package's own modules only: the Package entry does not export it.
 */
// It takes `(status, code)`; `httpErrorBodyCreate` takes `(error, status)`.
export const httpProblemCreate = (
	status: number,
	code: string,
	{
		extensions,
	}: { extensions?: Readonly<Record<string, unknown>> | null } = {},
): HttpProblem => {
	const traceId = httpTraceIdActive();
	return {
		// RFC 9457 3.2: a Project's own members, minus the standard ones, which the body sets itself.
		...Object.fromEntries(
			Object.entries(extensions ?? {}).filter(
				([name]) => !httpProblemStandardMembers.has(name),
			),
		),
		type: httpProblemType(status, code),
		status,
		title: STATUS_CODES[status] ?? "Unknown",
		...(traceId === undefined
			? {}
			: { instance: `urn:baseline:trace:${traceId}` }),
		code,
		...(traceId === undefined ? {} : { traceId }),
	};
};

/** The OpenAPI schema of a problem body whose `code` is one of `codes`. */
export const httpProblemSchemaCreate = (
	codes: readonly [string, ...string[]],
): z.ZodType<HttpProblem> =>
	z.object({
		type: z.string(),
		status: z.number().int(),
		title: z.string(),
		instance: z.string().optional(),
		// `x-extensible-enum`, not `enum`: oasdiff treats a new value as a compatible change, so a
		// route can answer a new error code on a status it already declares.
		code: z.string().openapi({ "x-extensible-enum": codes }),
		traceId: z.string().optional(),
		errors: z
			.array(z.object({ pointer: z.string(), detail: z.string() }))
			.optional(),
		// Zod types an optional key as `?: T | undefined`; HttpProblem leaves out `undefined`.
	}) as z.ZodType<HttpProblem>;
