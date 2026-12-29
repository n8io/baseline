import { describe, expect, it } from "vitest";
import { cliArgsBuild } from "./cli-args-build.ts";
import { cliCommandsRead } from "./cli-commands-read.ts";

// The generated SDK takes one argument per position: a path field, then a body (for any operation
// with a requestBody, even a GET), then the query. A method that sends no body keeps that position
// as undefined, so the query and the request object land where the SDK reads them.
const document = {
	paths: {
		"/api/v1/foos": {
			get: {
				operationId: "fooList",
				parameters: [
					{ in: "query", name: "status", schema: { type: "string" } },
				],
				requestBody: {
					content: { "application/json": { schema: { type: "object" } } },
				},
				tags: ["foo"],
			},
		},
	},
};

describe("cliArgsBuild", () => {
	it("keeps the body position as undefined for a GET with a requestBody, before its query", async () => {
		const [command] = cliCommandsRead(document);
		if (command === undefined) {
			throw new Error("the document has one operation");
		}
		expect(command.body).toBe(false);
		expect(
			await cliArgsBuild({ command, options: { status: "open" } }),
		).toEqual([undefined, { status: "open" }]);
	});
});
