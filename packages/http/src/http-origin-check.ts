/** Throws a `TypeError` naming `caller` unless `origin` is an http(s) origin with no path. */
export const httpOriginCheck = (caller: string, origin: string): void => {
	const parsed = URL.canParse(origin) ? new URL(origin) : null;
	if (
		parsed === null ||
		(parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
		parsed.origin !== origin
	) {
		throw new TypeError(
			`${caller}: origin must be an http(s) origin with no path, such as https://app.example, found "${origin}"`,
		);
	}
};
