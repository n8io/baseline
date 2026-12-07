/** The page a request is for, with React Router's `.data` suffix and `_routes` param removed. */
export const authnRequestUrlPagePath = (url: URL): string => {
	const pathname = url.pathname.endsWith("/_.data")
		? url.pathname.replace(/_\.data$/, "")
		: url.pathname.replace(/\.data$/, "");
	const search = new URLSearchParams(url.search);
	search.delete("_routes");
	const query = search.toString();
	return query ? `${pathname}?${query}` : pathname;
};

/** True for React Router's client-side data requests (`/foos.data`). */
export const authnRequestUrlIsData = (url: URL): boolean =>
	url.pathname.endsWith(".data");

/** The public URL of `path` on the configured `origin`; never the request's Host or `X-Forwarded-Proto`, which a client can set. */
export const authnRequestUrlPublic = (origin: string, path: string): URL =>
	new URL(path, origin);
