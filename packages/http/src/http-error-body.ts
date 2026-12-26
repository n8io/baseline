import type { ContentfulStatusCode } from "hono/utils/http-status";
import { type HttpProblem, httpProblemCreate } from "./http-problem.ts";

// The members a problem body sets itself, which an extension never replaces, nor adds when untraced.
const httpErrorBodyStandardMembers: ReadonlySet<string> = new Set([
	"code",
	"instance",
	"status",
	"title",
	"traceId",
	"type",
]);

/**
 * The problem body for a business error: `code` is the error's `type` tag, `title` the status's
 * reason phrase. Use it in a handler that maps a bounded context's error to its status.
 * `extensions` adds the Project's own members (RFC 9457 3.2), such as `{ field: "email" }`; none
 * replaces a standard member, and the traceId stays. Keep personal data out of them.
 */
export const httpErrorBodyCreate = (
	error: {
		extensions?: Readonly<Record<string, unknown>> | null;
		type: string;
	},
	status: ContentfulStatusCode,
): HttpProblem => ({
	...Object.fromEntries(
		Object.entries(error.extensions ?? {}).filter(
			([name]) => !httpErrorBodyStandardMembers.has(name),
		),
	),
	...httpProblemCreate(status, error.type),
});
