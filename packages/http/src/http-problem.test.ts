import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import { httpProblemCreate } from "./http-problem.ts";
import { httpTestFooErrorStatus } from "./http-test-foo-error.ts";
import { httpErrorResponsesCreate } from "./index.ts";

const documentCreate = (types: (keyof typeof httpTestFooErrorStatus)[]) =>
	new OpenAPIHono()
		.openapi(
			createRoute({
				method: "post",
				path: "/foos",
				responses: {
					201: { description: "Created" },
					...httpErrorResponsesCreate(httpTestFooErrorStatus, types),
				},
			}),
			(c) => c.body(null, 201),
		)
		.getOpenAPI31Document({
			info: { title: "test", version: "1" },
			openapi: "3.1.0",
		});

const oasdiffFound = spawnSync("oasdiff", ["--version"]).status === 0;

/** Runs `oasdiff breaking --fail-on ERR`; returns its exit code and output. */
const oasdiffRun = (base: unknown, revision: unknown) => {
	const dir = mkdtempSync(join(tmpdir(), "oasdiff-"));
	writeFileSync(join(dir, "base.json"), JSON.stringify(base));
	writeFileSync(join(dir, "revision.json"), JSON.stringify(revision));
	const result = spawnSync(
		"oasdiff",
		[
			"breaking",
			join(dir, "base.json"),
			join(dir, "revision.json"),
			"--fail-on",
			"ERR",
		],
		{ encoding: "utf8" },
	);
	return { output: result.stdout + result.stderr, status: result.status };
};

describe("an extensible error code", () => {
	it("documents `code` as a string whose known values are x-extensible-enum", () => {
		const conflict = documentCreate(["FooNameTaken"]).paths?.["/foos"]?.post
			?.responses?.["409"];

		expect(conflict).toMatchObject({
			content: {
				"application/problem+json": {
					schema: {
						properties: {
							code: { "x-extensible-enum": ["FooNameTaken"], type: "string" },
						},
					},
				},
			},
		});
	});

	// Run where the oasdiff binary is on PATH (CI's `check` job puts it there; the Package's own
	// job does not, so these two run locally and wherever it is installed).
	it.skipIf(!oasdiffFound)(
		"lets a route answer one more code on a status it already declares",
		() => {
			const result = oasdiffRun(
				documentCreate(["FooNameTaken"]),
				documentCreate(["FooNameTaken", "FooArchived"]),
			);

			expect(result.output).toContain("No breaking changes");
			expect(result.status).toBe(0);
		},
	);

	it.skipIf(!oasdiffFound)(
		"reports the one-time switch from enum as breaking",
		() => {
			const base = JSON.parse(JSON.stringify(documentCreate(["FooNameTaken"])));
			const code =
				base.paths["/foos"].post.responses["409"].content[
					"application/problem+json"
				].schema.properties.code;
			code.enum = code["x-extensible-enum"];
			delete code["x-extensible-enum"];

			const result = oasdiffRun(base, documentCreate(["FooNameTaken"]));

			// Projects older than app@8.1.0 saw this as breaking.
			expect(result.output).toContain("response-property-became-not-enum");
			expect(result.status).toBe(1);
		},
	);
});

describe("the problem type", () => {
	it("is about:blank when the code only restates the status", () => {
		expect(httpProblemCreate(404, "NotFound")).toStrictEqual({
			code: "NotFound",
			status: 404,
			title: "Not Found",
			type: "about:blank",
		});
	});

	it("is a URN named after the code otherwise", () => {
		expect(httpProblemCreate(409, "FooNameTaken").type).toBe(
			"urn:baseline:problem:foo-name-taken",
		);
		expect(httpProblemCreate(400, "ValidationFailed").type).toBe(
			"urn:baseline:problem:validation-failed",
		);
	});

	it("documents `instance` as an optional string", () => {
		const schema = documentCreate(["FooNameTaken"]).paths?.["/foos"]?.post
			?.responses?.["409"];

		expect(schema).toMatchObject({
			content: {
				"application/problem+json": {
					schema: { properties: { instance: { type: "string" } } },
				},
			},
		});
	});

	it("documents `type` as an optional uri-reference string", () => {
		const schema = documentCreate(["FooNameTaken"]).paths?.["/foos"]?.post
			?.responses?.["409"];

		expect(schema).toMatchObject({
			content: {
				"application/problem+json": {
					schema: { properties: { type: { type: "string" } } },
				},
			},
		});
	});
});
