// The first Postgres unique violation (23505) in `error` or its `.cause` chain. Drizzle wraps
// driver errors in DrizzleQueryError, so the pg error is a cause.
export const postgresUniqueViolationFind = (
	error: unknown,
): { constraint: string; detail: unknown } | undefined => {
	const seen = new Set<unknown>();
	let current: unknown = error;
	while (
		typeof current === "object" &&
		current !== null &&
		!seen.has(current)
	) {
		seen.add(current);
		if (
			"code" in current &&
			current.code === "23505" &&
			"constraint" in current &&
			typeof current.constraint === "string"
		) {
			return {
				constraint: current.constraint,
				detail: "detail" in current ? current.detail : undefined,
			};
		}
		current = "cause" in current ? current.cause : undefined;
	}
	return undefined;
};
