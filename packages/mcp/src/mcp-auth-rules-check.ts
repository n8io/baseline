import { sharedUrlIsLoopback } from "@n8io/baseline-shared";
import type { McpAuthRules } from "./mcp-auth.ts";

// Plain http is for loopback only (RFC 8252, RFC 6761): elsewhere a token would travel in the clear.
const urlIsSecure = (value: string): boolean => {
	if (!URL.canParse(value)) return false;
	const { protocol } = new URL(value);
	return (
		protocol === "https:" ||
		(protocol === "http:" && sharedUrlIsLoopback(value))
	);
};

/**
 * Throws a `TypeError` when `rules` could not serve a client: an empty audience, a `resource` or
 * issuer that is neither an https URL nor http on a loopback host, no issuer, or a `resource` with
 * a query or fragment (RFC 9728 section 2). `caller` names the function that asked, so the message
 * starts with it.
 */
export const mcpAuthRulesCheck = (
	caller: string,
	rules: McpAuthRules,
): void => {
	if (rules.audience.trim() === "") {
		throw new TypeError(`${caller}: audience must not be empty`);
	}
	if (!urlIsSecure(rules.resource)) {
		throw new TypeError(
			`${caller}: resource must be an https URL, or http on a loopback host, found "${rules.resource}"`,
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
		if (!urlIsSecure(server)) {
			throw new TypeError(
				`${caller}: authorizationServers must be https URLs, or http on a loopback host, found "${server}"`,
			);
		}
	}
};
