import { describe, expect, it } from "vitest";
import { apiCheckPatchAsMergePatch } from "./api-check-patch.ts";

describe("apiCheckPatchAsMergePatch", () => {
	const schema = { type: "object" };

	it("reads a PATCH body's application/json as application/merge-patch+json", () => {
		expect(
			apiCheckPatchAsMergePatch({
				info: { title: "app" },
				paths: {
					"/foos/{fooId}": {
						patch: {
							operationId: "fooUpdate",
							requestBody: {
								content: { "application/json": { schema } },
								required: true,
							},
						},
						put: {
							requestBody: { content: { "application/json": { schema } } },
						},
					},
				},
			}),
		).toStrictEqual({
			info: { title: "app" },
			paths: {
				"/foos/{fooId}": {
					patch: {
						operationId: "fooUpdate",
						requestBody: {
							content: { "application/merge-patch+json": { schema } },
							required: true,
						},
					},
					put: { requestBody: { content: { "application/json": { schema } } } },
				},
			},
		});
	});

	it("leaves a PATCH already merge-patch, a path with no PATCH and an empty document alone", () => {
		const paths = {
			"/a": {
				patch: {
					requestBody: {
						content: { "application/merge-patch+json": { schema } },
					},
				},
			},
			"/b": { get: {} },
			"/c": { patch: {} },
		};

		expect(apiCheckPatchAsMergePatch({ paths })).toStrictEqual({ paths });
		expect(apiCheckPatchAsMergePatch({})).toStrictEqual({ paths: {} });
	});
});
