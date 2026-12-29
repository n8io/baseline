import { describe, expect, it } from "vitest";
import type { McpAuthRules } from "./index.ts";
import { mcpAuthMetadataCreate, mcpAuthMetadataPath } from "./index.ts";

const rules: McpAuthRules = {
	audience: "https://app.localhost/mcp",
	authorizationServers: ["https://issuer.example"],
	resource: "https://app.localhost/mcp",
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
			resource: "https://app.localhost/mcp",
			scopes_supported: ["foo:read"],
		});
	});

	it("names the resource when the rules give a name", () => {
		expect(
			mcpAuthMetadataCreate({ ...rules, resourceName: "Classroom" }),
		).toStrictEqual({
			authorization_servers: ["https://issuer.example"],
			bearer_methods_supported: ["header"],
			resource: "https://app.localhost/mcp",
			resource_name: "Classroom",
			scopes_supported: ["foo:read"],
		});
	});

	it("has no suffix for a resource at the root", () => {
		expect(
			mcpAuthMetadataPath({ ...rules, resource: "https://app.localhost/" }),
		).toBe("/.well-known/oauth-protected-resource");
	});

	it("refuses a resource that is not an absolute URL", () => {
		expect(() => mcpAuthMetadataCreate({ ...rules, resource: "/mcp" })).toThrow(
			'mcpAuthMetadataCreate: resource must be an https URL, or http on a loopback host, found "/mcp"',
		);
	});

	it("refuses a resource with a query", () => {
		expect(() =>
			mcpAuthMetadataCreate({
				...rules,
				resource: "https://app.localhost/mcp?a=1",
			}),
		).toThrow("resource must have no query or fragment");
	});

	it("refuses an empty audience", () => {
		expect(() => mcpAuthMetadataCreate({ ...rules, audience: " " })).toThrow(
			"mcpAuthMetadataCreate: audience must not be empty",
		);
	});

	it("keeps every segment of a resource's path", () => {
		expect(
			mcpAuthMetadataPath({
				...rules,
				resource: "https://app.localhost/a/b/mcp",
			}),
		).toBe("/.well-known/oauth-protected-resource/a/b/mcp");
	});

	it("names the caller in the error of a path it refuses", () => {
		expect(() => mcpAuthMetadataPath({ ...rules, audience: " " })).toThrow(
			"mcpAuthMetadataPath: audience must not be empty",
		);
	});

	it("refuses a resource that is not http or https", () => {
		expect(() =>
			mcpAuthMetadataCreate({ ...rules, resource: "ftp://app.localhost/mcp" }),
		).toThrow(
			'mcpAuthMetadataCreate: resource must be an https URL, or http on a loopback host, found "ftp://app.localhost/mcp"',
		);
	});

	it("refuses a resource with a fragment", () => {
		expect(() =>
			mcpAuthMetadataCreate({
				...rules,
				resource: "https://app.localhost/mcp#x",
			}),
		).toThrow(
			'mcpAuthMetadataCreate: resource must have no query or fragment, found "https://app.localhost/mcp#x"',
		);
	});

	it("refuses an issuer that is not an absolute http or https URL", () => {
		for (const server of ["ftp://issuer.example", "issuer.example"]) {
			expect(() =>
				mcpAuthMetadataCreate({ ...rules, authorizationServers: [server] }),
			).toThrow(
				`mcpAuthMetadataCreate: authorizationServers must be https URLs, or http on a loopback host, found "${server}"`,
			);
		}
	});

	it("refuses a second issuer that is not a URL even when the first is", () => {
		expect(() =>
			mcpAuthMetadataCreate({
				...rules,
				authorizationServers: ["https://issuer.example", "nope"],
			}),
		).toThrow('found "nope"');
	});
});
