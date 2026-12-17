import { describe, expect, it } from "vitest";
import { apiSmokeMain, apiSmokeRoutesFind } from "./api-smoke.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./api-smoke.ts"], { query: "?raw" });

describe("apiSmokeRoutesFind", () => {
	it("keeps the GET and QUERY routes without a path parameter, sorted by path", () => {
		expect(
			apiSmokeRoutesFind({
				paths: {
					"/things": { get: {}, post: {}, query: {} },
					"/lists": { query: {} },
					"/lists/{listId}/items": { query: {} },
					"/things/{thingId}": { get: {} },
					"/reports": { get: { parameters: [{ required: true }] } },
					"/search": { get: { parameters: [{ required: false }] } },
					"/parts": { get: {} },
					"/jobs": { post: {} },
				},
			}),
		).toEqual([
			{ method: "QUERY", path: "/lists" },
			{ method: "GET", path: "/parts" },
			{ method: "GET", path: "/search" },
			{ method: "GET", path: "/things" },
			{ method: "QUERY", path: "/things" },
		]);
	});

	it("skips a QUERY whose body, inline or by reference, requires a field", () => {
		const body = (schema: object) => ({
			requestBody: { content: { "application/json": { schema } } },
		});
		expect(
			apiSmokeRoutesFind({
				components: {
					schemas: {
						Needs: { required: ["scopeId"] },
						Optional: { required: [] },
					},
				},
				paths: {
					"/inline": { query: body({ required: ["scopeId"] }) },
					"/needs": { query: body({ $ref: "#/components/schemas/Needs" }) },
					"/optional": {
						query: body({ $ref: "#/components/schemas/Optional" }),
					},
				},
			}),
		).toEqual([{ method: "QUERY", path: "/optional" }]);
	});

	it("finds nothing in a document without paths", () => {
		expect(apiSmokeRoutesFind({})).toEqual([]);
		expect(apiSmokeRoutesFind(null)).toEqual([]);
	});
});

describe("api-smoke --help", () => {
	it("prints the usage and returns without touching the network", async () => {
		const { fetch } = globalThis;
		const { log } = console;
		const lines: string[] = [];
		let fetched = false;
		console.log = (line: string) => {
			lines.push(line);
		};
		globalThis.fetch = (() => {
			fetched = true;
			return Promise.reject(new Error("no network"));
		}) as typeof globalThis.fetch;

		const code = await apiSmokeMain({ args: ["--help"] }).finally(() => {
			console.log = log;
			globalThis.fetch = fetch;
		});

		expect(lines.join("\n")).toContain("Usage: pnpm api-smoke");
		expect(code).toBeUndefined();
		expect(fetched).toBe(false);
	});
});
