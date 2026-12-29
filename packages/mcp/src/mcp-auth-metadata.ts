import type { McpAuthRules, McpProtectedResourceMetadata } from "./mcp-auth.ts";
import { mcpAuthRulesCheck } from "./mcp-auth-rules-check.ts";

/**
 * The protected-resource metadata of `rules` (RFC 9728), the body served at
 * `mcpAuthMetadataPath(rules)`. The audience is not in it: a client asks for `resource` and the
 * issuer puts it in `aud`. Throws a `TypeError` for a blank `audience`, no
 * `authorizationServers` issuer, a `resource` with a query or fragment, or a `resource` or issuer
 * that is neither https nor http on a loopback host (`localhost`, a `.localhost` name,
 * `127.0.0.0/8` or `::1`).
 */
export const mcpAuthMetadataCreate = (
	rules: McpAuthRules,
): McpProtectedResourceMetadata => {
	mcpAuthRulesCheck("mcpAuthMetadataCreate", rules);
	return {
		authorization_servers: [...rules.authorizationServers],
		bearer_methods_supported: ["header"],
		resource: rules.resource,
		...(rules.resourceName ? { resource_name: rules.resourceName } : {}),
		scopes_supported: [...rules.scopes],
	};
};
