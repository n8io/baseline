import { describe, expect, it } from "vitest";
import type { McpAuthRules } from "./mcp-auth.ts";
import { mcpAuthRulesCheck } from "./mcp-auth-rules-check.ts";

const rules: McpAuthRules = {
	audience: "https://app.example/mcp",
	authorizationServers: ["https://issuer.example"],
	resource: "https://app.example/mcp",
	scopes: [],
};
const loopback = [
	"http://localhost:3000/mcp",
	"http://app.localhost/mcp",
	"http://127.0.0.1:3000/mcp",
	"http://[::1]:3000/mcp",
];
const remote = [
	"http://app.example/mcp",
	"http://localhost.example.com/mcp",
	"http://10.0.0.1/mcp",
];

describe("mcpAuthRulesCheck", () => {
	it.each(remote)("refuses the plain http resource %s", (resource) => {
		expect(() =>
			mcpAuthRulesCheck("fooCreate", { ...rules, resource }),
		).toThrow(
			`fooCreate: resource must be an https URL, or http on a loopback host, found "${resource}"`,
		);
	});

	it.each(remote)("refuses the plain http issuer %s", (server) => {
		expect(() =>
			mcpAuthRulesCheck("fooCreate", {
				...rules,
				authorizationServers: ["https://issuer.example", server],
			}),
		).toThrow(
			`fooCreate: authorizationServers must be https URLs, or http on a loopback host, found "${server}"`,
		);
	});

	it.each(loopback)("accepts the loopback URL %s", (url) => {
		expect(() =>
			mcpAuthRulesCheck("fooCreate", {
				...rules,
				authorizationServers: [url],
				resource: url,
			}),
		).not.toThrow();
	});
});
