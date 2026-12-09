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

// A host no one can reach (RFC 2606): the origin `sharedUrlPathCreate` resolves a path against, then drops.
const pathBase = "http://path.invalid";

/**
 * A path with a query as one relative URL (`/foos?cursor=a%2Fb`), built with the URL API, never by joining
 * strings. `query` is anything `URLSearchParams` takes and is appended after any query `path` has; an empty
 * `query` leaves no `?`. Throws a `TypeError` for a `path` that names another host (`//x`, `https://x/`),
 * so the result never leaves the page's own origin.
 */
export const sharedUrlPathCreate = ({
	path,
	query,
}: {
	path: string;
	query?: ConstructorParameters<typeof URLSearchParams>[0] | null;
}): string => {
	const url = new URL(path, pathBase);
	if (url.origin !== pathBase) {
		throw new TypeError(
			"sharedUrlPathCreate: path must be a path on the page's own origin, not a URL or a //host",
		);
	}
	for (const [name, value] of new URLSearchParams(query ?? undefined)) {
		url.searchParams.append(name, value);
	}
	return url.href.slice(url.origin.length);
};
