import { postgresUniqueViolationFind } from "./postgres-unique-violation.ts";

/** True when `error` or any error in its `.cause` chain is a unique violation on `constraint`. */
export const postgresErrorIsUniqueViolation = (
	error: unknown,
	constraint: string,
): boolean => postgresUniqueViolationFind(error)?.constraint === constraint;
