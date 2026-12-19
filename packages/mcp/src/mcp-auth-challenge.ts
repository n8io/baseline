import type { McpAuthRules } from "./mcp-auth.ts";
import { mcpAuthMetadataPath } from "./mcp-auth-metadata-path.ts";

const quoted = (value: string): string =>
	`"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

/**
 * The `WWW-Authenticate` value that sends a client to the metadata (RFC 9728 section 5.1, RFC 6750
 * section 3). `error` is left out when no token was sent; `scope` names the scopes a 403
 * `insufficient_scope` asks for.
 */
export const mcpAuthChallenge = ({
	error,
	rules,
	scopes,
}: {
	error?: "insufficient_scope" | "invalid_token" | null;
	rules: McpAuthRules;
	scopes?: readonly string[] | null;
}): string => {
	const metadataUrl = new URL(mcpAuthMetadataPath(rules), rules.resource).href;
	const params = [
		...(error ? [`error=${quoted(error)}`] : []),
		...(scopes && scopes.length > 0
			? [`scope=${quoted(scopes.join(" "))}`]
			: []),
		`resource_metadata=${quoted(metadataUrl)}`,
	];
	return `Bearer ${params.join(", ")}`;
};
