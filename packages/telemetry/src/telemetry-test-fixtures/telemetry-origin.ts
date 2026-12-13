/** The origin of a collector on `127.0.0.1` at `port`, such as `http://127.0.0.1:4318`. */
export const telemetryOrigin = (port: number): string =>
	Object.assign(new URL("http://127.0.0.1"), { port: String(port) }).origin;
