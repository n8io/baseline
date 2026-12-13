/** One field of a value that may be an object, `undefined` for anything else. */
export const queueField = (value: unknown, key: string): unknown =>
	typeof value === "object" && value !== null
		? Reflect.get(value, key)
		: undefined;
