import { describe, expect, it } from "vitest";
import { dependencyExistsProblem } from "./dependency-exists-problem.ts";

const published: Record<string, object> = {
	"rolldown-vite": {
		time: { created: "2020-01-01T00:00:00Z" },
		versions: { "7.0.0": {} },
	},
	young: { time: { created: new Date().toISOString() } },
};

const problem = (name: string, spec: string, reason: string | null = null) => {
	const asked: string[] = [];
	const fetcher = (async (url: URL) => {
		const real = url.pathname.slice(1);
		asked.push(real);
		return Object.hasOwn(published, real)
			? Response.json(published[real])
			: new Response("{}", { status: 404 });
	}) as unknown as typeof fetch;
	return dependencyExistsProblem({
		cache: new Map(),
		fetcher,
		name,
		policy: { exclude: [], minutes: 1440 },
		reason,
		spec,
	}).then((found) => ({ asked, found }));
};

describe("dependency-exists-problem", () => {
	it("passes an alias whose real package passes", async () => {
		expect(await problem("vite", "npm:rolldown-vite@^7.0.0")).toEqual({
			asked: ["rolldown-vite"],
			found: null,
		});
	});

	it.each([
		["npm:lodahs@1", "lodahs is not on npm"],
		["npm:rolldown-vite@9.9.9", "rolldown-vite@9.9.9 is not on npm"],
		["npm:young@^1", "under the 1440 minute minimumReleaseAge"],
	])("checks the real package of %s", async (spec, expected) => {
		expect((await problem("lodash", spec)).found).toContain(expected);
	});

	it("asks the registry nothing about a listed git spec", async () => {
		expect(await problem("b", "github:a/b", "`github:a/b`")).toEqual({
			asked: [],
			found: null,
		});
	});

	it("does not let a quoted registry spec skip the registry", async () => {
		expect((await problem("lodahs", "^1", "`^1`")).found).toBe(
			"lodahs is not on npm",
		);
	});
});
