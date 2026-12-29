/**
 * What the MCP server requires of a client, apart from the API's own sign-in.
 *
 * - `audience` is the one value a token's `aud` must hold. The API's audience is never accepted
 *   here, and this one is never accepted there.
 * - A token is never passed on: a tool calls its Use case in the same process as the Actor the
 *   token names, and never sends the client's token, or a copy of it, to another service.
 * - A request with a missing or invalid token gets 401 with
 *   `WWW-Authenticate: Bearer resource_metadata="<metadata URL>"` (RFC 9728, MCP authorization). A token that lacks a scope gets 403 with `error="insufficient_scope"`.
 */
export type McpAuthRules = {
	readonly audience: string;
	/**
	 * The absolute URL of the MCP endpoint, which is also the token's resource. It is https, or http
	 * only on a loopback host (`localhost`, a `.localhost` name, `127.0.0.0/8` or `::1`).
	 */
	readonly resource: string;
	/** What a client shows for this server, sent as `resource_name` (RFC 9728); none by default. */
	readonly resourceName?: string | null;
	/**
	 * Issuers a client may get a token from; at least one. Each is https, or http only on a loopback
	 * host (`localhost`, a `.localhost` name, `127.0.0.0/8` or `::1`).
	 */
	readonly authorizationServers: readonly string[];
	readonly scopes: readonly string[];
};

/**
 * The body of `/.well-known/oauth-protected-resource/mcp` (RFC 9728, the well-known path with the endpoint's path added), which tells a client where to
 * get a token for this server. Names are the RFC's own, so a generic client reads them.
 */
export type McpProtectedResourceMetadata = {
	readonly authorization_servers: readonly string[];
	readonly bearer_methods_supported: readonly ["header"];
	readonly resource: string;
	readonly resource_name?: string;
	readonly scopes_supported: readonly string[];
};
