import type { McpAuthRules } from "./mcp-auth.ts";

const urlIsAbsolute = (value: string): boolean => {
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:";
	} catch {
		return false;
	}
};

/**
 * Throws a `TypeError` when `rules` could not serve a client: an empty audience, a `resource` or
 * issuer that is not an absolute http(s) URL, no issuer, or a `resource` with a query or fragment
 * (RFC 9728 section 2). `caller` names the function that asked, so the message starts with it.
 */
export const mcpAuthRulesCheck = (
	caller: string,
	rules: McpAuthRules,
): void => {
	if (rules.audience.trim() === "") {
		throw new TypeError(`${caller}: audience must not be empty`);
	}
	if (!urlIsAbsolute(rules.resource)) {
		throw new TypeError(
			`${caller}: resource must be an absolute http(s) URL, found "${rules.resource}"`,
		);
	}
	const resource = new URL(rules.resource);
	if (resource.search !== "" || resource.hash !== "") {
		throw new TypeError(
			`${caller}: resource must have no query or fragment, found "${rules.resource}"`,
		);
	}
	if (rules.authorizationServers.length === 0) {
		throw new TypeError(
			`${caller}: authorizationServers needs at least one issuer`,
		);
	}
	for (const server of rules.authorizationServers) {
		if (!urlIsAbsolute(server)) {
			throw new TypeError(
				`${caller}: authorizationServers must be absolute http(s) URLs, found "${server}"`,
			);
		}
	}
};
