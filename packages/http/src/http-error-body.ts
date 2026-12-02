import type { ContentfulStatusCode } from "hono/utils/http-status";
import { type HttpProblem, httpProblemCreate } from "./http-problem.ts";

/**
 * The problem body for a business error: `code` is the error's `type` tag, `title` the status's
 * reason phrase. Use it in a handler that maps a bounded context's error to its status.
 */
export const httpErrorBodyCreate = (
	error: { type: string },
	status: ContentfulStatusCode,
): HttpProblem => httpProblemCreate(status, error.type);
