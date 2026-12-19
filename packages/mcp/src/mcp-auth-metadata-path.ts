import type { McpAuthRules } from "./mcp-auth.ts";
import { mcpAuthRulesCheck } from "./mcp-auth-rules-check.ts";

const wellKnown = "/.well-known/oauth-protected-resource";

/**
 * The path the protected-resource metadata is served at: the well-known path with the resource's
 * own path added (RFC 9728 section 3), so `https://app.example/mcp` is
 * `/.well-known/oauth-protected-resource/mcp`. A resource at the root has no suffix. Throws a
 * `TypeError` for rules that `mcpAuthRulesCheck` refuses.
 */
export const mcpAuthMetadataPath = (rules: McpAuthRules): string => {
	mcpAuthRulesCheck("mcpAuthMetadataPath", rules);
	const { pathname } = new URL(rules.resource);
	return pathname === "/" ? wellKnown : `${wellKnown}${pathname}`;
};
