/**
 * Whether `url`'s host is the machine itself: `localhost`, a `.localhost` name (RFC 6761), an
 * address in `127.0.0.0/8`, or `::1`.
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
		hostname.endsWith(".localhost") ||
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

// A query key is compared decoded, as lower-case letters and digits only, so `Access-Token`, `access_token`
// and `accessToken` are one key. A key is sensitive when it is one of these or ends in one of them.
const queryKeysSensitiveExact = new Set([
	"auth",
	"bearer",
	"code",
	"cookie",
	"csrf",
	"jwt",
	"key",
	"otp",
	"pass",
	"pwd",
	"sid",
	"sig",
	"signature",
	"state",
]);
const queryKeysSensitiveSuffix = [
	"accesskey",
	"apikey",
	"authorization",
	"credential",
	"credentials",
	"password",
	"passwd",
	"privatekey",
	"secret",
	"session",
	"sessionid",
	"sessionkey",
	"signature",
	"signingkey",
	"token",
	"xsrf",
];

const queryRedacted = "REDACTED";

const queryKeyIsSensitive = (rawKey: string): boolean => {
	let key = rawKey;
	try {
		key = decodeURIComponent(rawKey.replace(/\+/g, " "));
	} catch {
		// A key that is not valid percent-encoding is compared as written.
	}
	const plain = key.toLowerCase().replace(/[^a-z0-9]/g, "");
	return (
		queryKeysSensitiveExact.has(plain) ||
		queryKeysSensitiveSuffix.some((suffix) => plain.endsWith(suffix))
	);
};

/**
 * `query` with the value of every sensitive parameter replaced by `REDACTED`, keys and order kept
 * (`"code=abc&page=2"` becomes `"code=REDACTED&page=2"`). A parameter is sensitive when its decoded key,
 * in any case and ignoring `-`, `_` and other punctuation, is `token`, `code`, `key`, `secret`,
 * `signature`, `sig`, `auth`, `state`, `jwt`, `sid`, `otp`, `pass`, `pwd`, `bearer`, `cookie` or `csrf`,
 * or ends in `token`, `secret`, `password`, `apikey`, `accesskey`, `privatekey`, `signingkey`,
 * `sessionkey`, `authorization`, `credential`, `session`, `xsrf` or `signature`. `all: true` replaces every value, for
 * output that must hold no input text. A leading `?` is kept. It never throws, and it runs in browsers.
 */
export const sharedUrlQueryRedact = ({
	all,
	query,
}: {
	all?: boolean | null;
	query: string;
}): string => {
	const prefix = query.startsWith("?") ? "?" : "";
	return `${prefix}${query
		.slice(prefix.length)
		.split("&")
		.map((pair) => {
			const at = pair.indexOf("=");
			if (at === -1) {
				return pair;
			}
			return all === true || queryKeyIsSensitive(pair.slice(0, at))
				? `${pair.slice(0, at)}=${queryRedacted}`
				: pair;
		})
		.join("&")}`;
};
