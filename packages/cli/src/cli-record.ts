/** An object's own entries as a record; anything that is not an object reads as empty. */
export const cliRecordOf = (value: unknown): Record<string, unknown> =>
	typeof value === "object" && value !== null
		? Object.fromEntries(Object.entries(value))
		: {};
