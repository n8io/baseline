import { describe, expect, it } from "vitest";
import { mcpOpenCallRun } from "../apps/app/src/mcp-open-call.ts";
import { cliCommandsRead } from "../packages/cli/src/cli-commands-read.ts";
import { mcpToolsCreate } from "../packages/mcp/src/mcp-tools.ts";

// Each way the readers once disagreed: a chain of `$ref`s, an operation's parameter replacing the
// path item's, and a JSON body listed after another type.
const document = {
	components: {
		parameters: {
			Limit: { in: "query", name: "limit", schema: { type: "integer" } },
			LimitAlias: { $ref: "#/components/parameters/Limit" },
		},
		requestBodies: {
			Thing: {
				content: {
					"text/plain": {
						schema: { properties: { text: {} }, type: "object" },
					},
					"application/merge-patch+json": {
						schema: { $ref: "#/components/schemas/Thing" },
					},
				},
			},
		},
		schemas: {
			Thing: { properties: { name: { type: "string" } }, type: "object" },
		},
	},
	paths: {
		"/things/{thingId}": {
			parameters: [
				{ in: "path", name: "thingId", required: true },
				{ $ref: "#/components/parameters/LimitAlias" },
				{ in: "query", name: "dry", schema: { type: "string" } },
			],
			patch: {
				operationId: "thingUpdate",
				parameters: [{ in: "query", name: "dry", schema: { type: "boolean" } }],
				requestBody: { $ref: "#/components/requestBodies/Thing" },
				tags: ["thing"],
			},
		},
	},
};

const media = "application/merge-patch+json";
const names = ["dry", "limit", "name", "thingId"];

const tools = () =>
	mcpToolsCreate({ document, policy: { writes: ["thingUpdate"] } });

describe("one OpenAPI document through every reader", () => {
	it("gives the CLI and the MCP the same parameter set", () => {
		const [command] = cliCommandsRead(document);
		const [tool] = tools();

		expect(command?.fields.map((field) => field.name).toSorted()).toStrictEqual(
			names,
		);
		expect(
			Object.keys(tool?.inputSchema["properties"] ?? {}).toSorted(),
		).toStrictEqual(names);
		expect(command?.fields.find(({ name }) => name === "dry")?.kind).toBe(
			"boolean",
		);
		expect(tool?.inputSchema["properties"]).toMatchObject({
			dry: { type: "boolean" },
		});
	});

	it("sends the Template's call with the same parameters and body media", async () => {
		const [tool] = tools();
		const calls: { init: RequestInit; path: string }[] = [];

		expect(tool?.operation.bodyMedia).toBe(media);
		if (tool === undefined) return;
		await mcpOpenCallRun({
			actor: { id: "u1", kind: "user", scopes: [] },
			api: (call) => {
				calls.push(call);
				return new Response("{}");
			},
			args: { dry: true, limit: 2, name: "n", thingId: "a" },
			tool,
		});

		expect(calls[0]?.path).toBe("/things/a?dry=true&limit=2");
		expect(calls[0]?.init.body).toBe('{"name":"n"}');
		expect(calls[0]?.init.headers).toMatchObject({ "content-type": media });
	});
});
