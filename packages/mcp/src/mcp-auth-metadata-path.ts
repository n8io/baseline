import type { McpAuthRules } from "./mcp-auth.ts";
import { mcpAuthRulesCheck } from "./mcp-auth-rules-check.ts";

// A host no one can reach (RFC 2606): the origin the resource's path is resolved against, then dropped.
const wellKnownBase = new URL(
	"http://path.invalid/.well-known/oauth-protected-resource/",
);
const wellKnown = wellKnownBase.pathname.replace(/\/$/, "");

/**
 * The path the protected-resource metadata is served at: the well-known path with the resource's
 * own path added (RFC 9728 section 3), so `https://app.example/mcp` is
 * `/.well-known/oauth-protected-resource/mcp`. A resource at the root has no suffix. Throws a
 * `TypeError` for a blank `audience`, no `authorizationServers` issuer, a `resource` with a query or
 * fragment, or a `resource` or issuer that is neither https nor http on a loopback host
 * (`localhost`, a `.localhost` name, `127.0.0.0/8` or `::1`).
 */
export const mcpAuthMetadataPath = (rules: McpAuthRules): string => {
	mcpAuthRulesCheck("mcpAuthMetadataPath", rules);
	const { pathname } = new URL(rules.resource);
	const segments = pathname.split("/").filter((segment) => segment !== "");
	return segments.length === 0
		? wellKnown
		: new URL(segments.join("/"), wellKnownBase).pathname;
};
