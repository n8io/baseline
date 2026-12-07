import { z } from "zod";

// A Model's text field: a string with no NUL. Postgres refuses `\0` in text, so a NUL that passed
// would be a 500 at the insert; here it is a 400. Chain the length rules on it.
export const textSchema = z
	.string()
	.refine((value) => !value.includes("\0"), "Must not contain a NUL character");
