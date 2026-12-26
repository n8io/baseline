// A word of a route's own path, or a version such as `v1`. Anything else may be an id, a token or a name.
const segmentPlain = /^(?:[a-z][a-z-]{0,31}|v\d{1,3})$/;

// A built file, whose hashed name says which code threw.
const pathIsAsset = (path: string): boolean => /^\/assets\/[\w.-]+$/.test(path);

// Resolves a path of the page's own origin, and marks the result as one.
const base = "http://page.invalid";

const pathClean = (path: string): string =>
	pathIsAsset(path)
		? path
		: path
				.split("/")
				.map((part) => (part === "" || segmentPlain.test(part) ? part : ":id"))
				.join("/");

/**
 * A URL from a browser's report without what may be private: no query, fragment or credentials, and
 * `:id` for each path segment that is not a plain word. A path stays a path. A URL that is not http(s),
 * such as a browser extension's, keeps its scheme and host. Undefined for what is no URL.
 */
export const errorTrackingBrowserUrlClean = (
	value: unknown,
): string | undefined => {
	if (typeof value !== "string" || !URL.canParse(value, base)) return undefined;
	const url = new URL(value, base);
	// mutates: the URL API has no other way to drop these; `url` is this function's own
	Object.assign(url, { hash: "", password: "", search: "", username: "" });
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		Object.assign(url, { pathname: "" });
		return url.host === "" ? undefined : url.href;
	}
	Object.assign(url, { pathname: pathClean(url.pathname) });
	return url.origin === base ? url.pathname : url.href;
};
