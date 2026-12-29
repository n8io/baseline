import type { Actor, Authn } from "@n8io/baseline-authn";
import { authnState } from "@n8io/baseline-authn/adapter";
import type { MiddlewareHandler } from "hono";
import type { McpAuthRules } from "./mcp-auth.ts";
import { mcpAuthChallenge } from "./mcp-auth-challenge.ts";
import { mcpAuthRulesCheck } from "./mcp-auth-rules-check.ts";

declare module "hono" {
	interface ContextVariableMap {
		/** The Actor the MCP request's token names; set only by `mcpAuthMiddlewareCreate`. */
		mcpActor: Actor;
	}
}

/** What `mcpAuthMiddlewareCreate` takes. */
export type McpAuthMiddlewareOptions = {
	/**
	 * The MCP's own `Authn`, made with `audience` equal to `rules.audience`; never the API's, so a
	 * token minted for the API fails here.
	 */
	authn: Authn;
	rules: McpAuthRules;
	/** Scopes the Actor must hold, all of them, or the request gets 403 `insufficient_scope`. `null` means none beyond a valid token. */
	scopes?: readonly string[] | null;
};

const bearerFrom = (header: string | undefined): string | undefined =>
	header === undefined ? undefined : /^Bearer +([^\s]+)$/i.exec(header)?.[1];

/**
 * Guards the MCP endpoint. A missing token gets 401 with `WWW-Authenticate: Bearer
 * resource_metadata="<url>"`; a token that is malformed, expired or minted for another audience
 * gets 401 with `error="invalid_token"` too; a valid token without every required scope gets 403
 * with `error="insufficient_scope"`; a person the app's `actorLookup` turned away gets 403
 * `access_denied` with no challenge. A valid token sets `c.var.mcpActor`. The token is read once
 * and never stored, logged or sent anywhere: a tool runs its Use case in process as that Actor. A
 * sign-in provider outage is not a bad token and rejects. Throws a `TypeError` for a blank
 * `audience`, no `authorizationServers` issuer, a `resource` with a query or fragment, a `resource`
 * or issuer that is neither https nor http on a loopback host (`localhost`, a `.localhost` name,
 * `127.0.0.0/8` or `::1`), an `authn` that did not come from `authnCreate`, or whose audience is not `rules.audience`.
 */
export const mcpAuthMiddlewareCreate = ({
	authn,
	rules,
	scopes,
}: McpAuthMiddlewareOptions): MiddlewareHandler => {
	mcpAuthRulesCheck("mcpAuthMiddlewareCreate", rules);
	const state = authnState(authn, "mcpAuthMiddlewareCreate");
	if (state.audience !== rules.audience) {
		throw new TypeError(
			`mcpAuthMiddlewareCreate: authn audience must equal rules.audience "${rules.audience}", found "${state.audience}"`,
		);
	}
	const required = scopes ?? [];
	return async (c, next) => {
		const token = bearerFrom(c.req.header("Authorization"));
		const verified =
			token === undefined ? undefined : await state.verify(token);
		// Signing in again cannot help this person, so no challenge asks the client to.
		if (verified?.status === "refused") {
			return c.json({ error: "access_denied" }, 403);
		}
		if (verified?.status !== "valid") {
			return c.json(
				{ error: token === undefined ? "unauthorized" : "invalid_token" },
				401,
				{
					"WWW-Authenticate": mcpAuthChallenge({
						error: token === undefined ? null : "invalid_token",
						rules,
					}),
				},
			);
		}
		const { actor } = verified;
		if (!required.every((scope) => actor.scopes.includes(scope))) {
			return c.json({ error: "insufficient_scope" }, 403, {
				"WWW-Authenticate": mcpAuthChallenge({
					error: "insufficient_scope",
					rules,
					scopes: required,
				}),
			});
		}
		c.set("mcpActor", actor);
		return next();
	};
};
