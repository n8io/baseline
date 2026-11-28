const urlSslParams = ["ssl", "sslcert", "sslkey", "sslmode", "sslrootcert"];

/**
 * Throws unless `value` starts with `<scheme>://` for one of `schemes` (given in lower case),
 * whatever the case of the value's scheme, as RFC 3986 makes schemes case-insensitive. The
 * message names the scheme found, in lower case, but never the value, which may hold a password.
 * `caller` is the public function that was handed it and `name` its option.
 */
export const sharedConnectionSchemeAssert = ({
	caller,
	name,
	schemes,
	value,
}: {
	caller: string;
	name: string;
	schemes: readonly string[];
	value: string;
}): void => {
	const lower = value.toLowerCase();
	if (schemes.some((scheme) => lower.startsWith(`${scheme}://`))) return;
	const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1];
	const found = scheme ? `"${scheme.toLowerCase()}://"` : "no scheme";
	const expected = schemes.map((allowed) => `${allowed}://`).join(" or ");
	throw new TypeError(
		`${caller}: ${name} must start with ${expected}, found ${found}`,
	);
};

/**
 * Throws unless `databaseUrl` is a Postgres URL. The message names the scheme but never the URL,
 * which may hold a password. `caller` is the public function that was handed the URL.
 */
export const sharedConnectionUrlAssert = (
	databaseUrl: string,
	caller: string,
): void => {
	sharedConnectionSchemeAssert({
		caller,
		name: "databaseUrl",
		schemes: ["postgres", "postgresql"],
		value: databaseUrl,
	});
};

/**
 * Throws when `vendor.ssl` and an `ssl*` URL parameter both set TLS. pg lets the URL win, so the
 * vendor value would do nothing, silently. Also throws on a URL that does not parse, without
 * echoing it: Node's own error would carry the password.
 */
export const sharedConnectionSslAssert = ({
	caller,
	databaseUrl,
	vendor,
}: {
	caller: string;
	databaseUrl: string;
	vendor: object;
}): void => {
	let params: URLSearchParams;
	try {
		params = new URL(databaseUrl).searchParams;
	} catch {
		throw new TypeError(`${caller}: databaseUrl is not a valid URL`);
	}
	const sslParam = urlSslParams.find((name) => params.has(name));
	if ("ssl" in vendor && sslParam !== undefined) {
		throw new TypeError(
			`${caller}: vendor.ssl is not allowed with ${sslParam} in databaseUrl: pg lets the URL win; set TLS in one place`,
		);
	}
};
