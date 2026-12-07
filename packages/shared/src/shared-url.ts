/**
 * Whether `url`'s host is the machine itself: `localhost`, an address in `127.0.0.0/8`, or `::1`.
 * A URL that does not parse is not loopback. It reads the host only, so it runs in browsers too.
 */
export const sharedUrlIsLoopback = (url: string): boolean => {
	let hostname: string;
	try {
		({ hostname } = new URL(url));
	} catch {
		return false;
	}
	return (
		hostname === "localhost" ||
		hostname === "[::1]" ||
		/^127(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(hostname)
	);
};
