import { describe, expect, it } from "vitest";
import { mcpAuthChallenge } from "./mcp-auth-challenge.ts";

const rules = {
	audience: "https://app.localhost/mcp",
	authorizationServers: ["https://issuer.example"],
	resource: "https://app.localhost/mcp",
	scopes: [],
};
const metadata =
	'resource_metadata="https://app.localhost/.well-known/oauth-protected-resource/mcp"';

describe("mcpAuthChallenge", () => {
	it("holds only the metadata when nothing else is asked", () => {
		expect(mcpAuthChallenge({ rules })).toBe(`Bearer ${metadata}`);
	});

	it("leaves out scope for no scopes and for an empty list", () => {
		expect(mcpAuthChallenge({ rules, scopes: null })).toBe(
			`Bearer ${metadata}`,
		);
		expect(mcpAuthChallenge({ rules, scopes: [] })).toBe(`Bearer ${metadata}`);
	});

	it("names one scope, then several joined by spaces", () => {
		expect(mcpAuthChallenge({ rules, scopes: ["a:read"] })).toBe(
			`Bearer scope="a:read", ${metadata}`,
		);
		expect(mcpAuthChallenge({ rules, scopes: ["a:read", "b:write"] })).toBe(
			`Bearer scope="a:read b:write", ${metadata}`,
		);
	});

	it("puts the error first and escapes a quote and a backslash", () => {
		expect(
			mcpAuthChallenge({
				error: "insufficient_scope",
				rules,
				scopes: ['a"b\\c'],
			}),
		).toBe(
			`Bearer error="insufficient_scope", scope="a\\"b\\\\c", ${metadata}`,
		);
	});
});
