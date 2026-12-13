/** Whether two flag values are the same by content: primitives, arrays and plain objects. */
export const featureFlagsValueIsEqual = (a: unknown, b: unknown): boolean => {
	if (Object.is(a, b)) {
		return true;
	}
	if (
		typeof a !== "object" ||
		typeof b !== "object" ||
		a === null ||
		b === null
	) {
		return false;
	}
	if (Array.isArray(a) || Array.isArray(b)) {
		return (
			Array.isArray(a) &&
			Array.isArray(b) &&
			a.length === b.length &&
			a.every((item, index) => featureFlagsValueIsEqual(item, b[index]))
		);
	}
	const entries = Object.entries(a);
	return (
		entries.length === Object.keys(b).length &&
		entries.every(
			([key, value]) =>
				Object.hasOwn(b, key) &&
				featureFlagsValueIsEqual(value, Reflect.get(b, key)),
		)
	);
};
