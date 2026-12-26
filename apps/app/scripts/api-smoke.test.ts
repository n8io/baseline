import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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

	it("marks a read whose every way in needs the role user", () => {
		const read = (...security: Record<string, string[]>[]) => ({
			get: { security },
		});
		expect(
			apiSmokeRoutesFind({
				paths: {
					"/a-people": read({ bearer: ["user"] }),
					"/b-everyone": read({ bearer: [] }),
					"/c-either": read({ bearer: ["user"] }, { bearer: [] }),
					"/d-public": read(),
					"/e-people": { query: { security: [{ bearer: ["user"] }] } },
				},
			}),
		).toEqual([
			{ method: "GET", path: "/a-people", userOnly: true },
			{ method: "GET", path: "/b-everyone" },
			{ method: "GET", path: "/c-either" },
			{ method: "GET", path: "/d-public" },
			{ method: "QUERY", path: "/e-people", userOnly: true },
		]);
	});

	it("finds nothing in a document without paths", () => {
		expect(apiSmokeRoutesFind({})).toEqual([]);
		expect(apiSmokeRoutesFind(null)).toEqual([]);
	});
});

describe("api-smoke on a read for people only", () => {
	const smokeRun = async (status: number) => {
		await using server = createServer((req, res) => {
			const answers: Record<string, [number, object]> = {
				"/api/v1/openapi.json": [
					200,
					{
						paths: { "/mine": { get: { security: [{ bearer: ["user"] }] } } },
					},
				],
				"/auth/token": [200, { access_token: "t", expires_in: 900 }],
				"/mine": [status, {}],
			};
			const [code, body] = answers[req.url ?? ""] ?? [404, {}];
			res.writeHead(code, { "content-type": "application/json" });
			res.end(JSON.stringify(body));
		}).listen(0, "127.0.0.1");
		await once(server, "listening");
		const { port } = server.address() as AddressInfo;
		const { origin } = Object.assign(new URL("http://127.0.0.1"), {
			port: String(port),
		});
		const { log } = console;
		const lines: string[] = [];
		console.log = (line: string) => {
			lines.push(line);
		};
		const code = await apiSmokeMain({
			args: ["--url", origin],
		}).finally(() => {
			console.log = log;
		});
		return { code, output: lines.join("\n") };
	};

	it("passes when the read refuses the dev client", async () => {
		const { code, output } = await smokeRun(403);

		expect(output).toMatch(/^ok {3}GET \/mine 403 \d+ms$/m);
		expect(code).toBe(0);
	});

	it.each([200, 401, 500])("fails when it answers %s", async (status) => {
		const { code, output } = await smokeRun(status);

		expect(output).toContain(`FAIL GET /mine ${status}`);
		expect(output).toContain("for people only");
		expect(code).toBe(1);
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
