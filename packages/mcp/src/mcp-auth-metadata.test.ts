import { describe, expect, it } from "vitest";
import type { McpAuthRules } from "./index.ts";
import { mcpAuthMetadataCreate, mcpAuthMetadataPath } from "./index.ts";

const rules: McpAuthRules = {
	audience: "http://app.localhost/mcp",
	authorizationServers: ["https://issuer.example"],
	resource: "http://app.localhost/mcp",
	scopes: ["foo:read"],
};

describe("mcpAuthMetadataCreate and mcpAuthMetadataPath", () => {
	it("puts the endpoint's path after the well-known path", () => {
		expect(mcpAuthMetadataPath(rules)).toBe(
			"/.well-known/oauth-protected-resource/mcp",
		);
	});

	it("lists the resource, issuers and scopes", () => {
		expect(mcpAuthMetadataCreate(rules)).toStrictEqual({
			authorization_servers: ["https://issuer.example"],
			bearer_methods_supported: ["header"],
			resource: "http://app.localhost/mcp",
			scopes_supported: ["foo:read"],
		});
	});

	it("has no suffix for a resource at the root", () => {
		expect(
			mcpAuthMetadataPath({ ...rules, resource: "http://app.localhost/" }),
		).toBe("/.well-known/oauth-protected-resource");
	});

	it("refuses a resource that is not an absolute URL", () => {
		expect(() => mcpAuthMetadataCreate({ ...rules, resource: "/mcp" })).toThrow(
			'mcpAuthMetadataCreate: resource must be an absolute http(s) URL, found "/mcp"',
		);
	});

	it("refuses a resource with a query", () => {
		expect(() =>
			mcpAuthMetadataCreate({
				...rules,
				resource: "http://app.localhost/mcp?a=1",
			}),
		).toThrow("resource must have no query or fragment");
	});

	it("refuses an empty audience", () => {
		expect(() => mcpAuthMetadataCreate({ ...rules, audience: " " })).toThrow(
			"mcpAuthMetadataCreate: audience must not be empty",
		);
	});
});
