/** The OpenPanel cloud API, used when `vendor.apiUrl` is left out. */
export const analyticsOpenpanelApiUrlDefault = "https://api.openpanel.dev";

/**
 * Checks a self-hosted OpenPanel API URL and returns it as a `URL` whose path ends in exactly one slash,
 * so `new URL("track", url)` lands under it (`https://host/api/` gives `https://host/api/track`). Throws a
 * `TypeError` for anything but an `https` URL with no query, fragment or credentials, so the
 * client ID and secret cannot go to a URL with something else of its own.
 */
export const analyticsOpenpanelApiUrlParse = (apiUrl: string): URL => {
	const url = URL.canParse(apiUrl) ? new URL(apiUrl) : null;
	if (
		url === null ||
		url.protocol !== "https:" ||
		url.search !== "" ||
		url.hash !== "" ||
		url.username !== "" ||
		url.password !== "" ||
		apiUrl.includes("?") ||
		apiUrl.includes("#")
	) {
		throw new TypeError(
			`analyticsOpenpanelCreate: vendor.apiUrl must be an https URL with no query, fragment or credentials, such as https://analytics.example.com/api, found ${JSON.stringify(apiUrl)}`,
		);
	}
	url.pathname = url.pathname.replace(/\/*$/, "/");
	return url;
};
