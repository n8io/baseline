/**
 * The origin the browser reaches for flag values and the live stream: Flipt's `url`. Put it in
 * the page's Content Security Policy `connect-src`: without it the browser blocks every request
 * and each flag reads as its fallback. A relative `url` (`/flags`, a proxy on the page's own
 * origin) needs none, so it returns no origin, as does one that is not an http or https URL.
 */
export const featureFlagsBrowserFliptOrigins = ({
	url,
}: {
	url: string;
}): readonly string[] => {
	const parsed = URL.canParse(url) ? new URL(url) : null;
	return parsed?.protocol === "https:" || parsed?.protocol === "http:"
		? [parsed.origin]
		: [];
};
