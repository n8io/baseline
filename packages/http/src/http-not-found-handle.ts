import type { NotFoundHandler } from "hono";
import { httpProblemCreate, httpProblemHeaders } from "./http-problem.ts";

/** Answers an unknown path with a JSON 404 `NotFound`, never HTML. */
export const httpNotFoundHandle: NotFoundHandler = (c) =>
	c.json(httpProblemCreate(404, "NotFound"), 404, httpProblemHeaders);
