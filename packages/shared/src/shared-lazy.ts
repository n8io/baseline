/**
 * Wraps `create` so it runs on the first call and every later call returns that same value. A
 * Package uses it to take a metric instrument on first use, after the telemetry preload has
 * registered the meter provider, and to hold it for the life of the process.
 */
export const sharedLazy = <T>(create: () => T): (() => T) => {
	let made = false;
	let value: T;
	return () => {
		if (!made) {
			value = create();
			made = true;
		}
		return value;
	};
};
