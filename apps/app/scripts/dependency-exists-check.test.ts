import { describe, expect, it } from "vitest";
import {
	dependencyExistsAdded,
	dependencyExistsAddedIsListed,
	dependencyExistsAddedTarget,
} from "./dependency-exists-added.ts";
import { dependencyExistsCheck } from "./dependency-exists-check.ts";
import { dependencyExistsPolicy } from "./dependency-exists-policy.ts";
import { dependencyExistsRegistry } from "./dependency-exists-registry.ts";

const day = 1440;
const now = Date.parse("2026-12-13T00:00:00Z");
const check = (over: Partial<Parameters<typeof dependencyExistsCheck>[0]>) =>
	dependencyExistsCheck({
		minutes: day,
		name: "left-pad",
		now,
		packument: {
			time: { created: "2020-01-01T00:00:00Z" },
			versions: { "1.0.0": {} },
		},
		skipAge: false,
		spec: "^1.0.0",
		...over,
	});

describe("dependency-exists", () => {
	it("lists new and changed dependencies, leaving local specs out", () => {
		expect(
			dependencyExistsAdded({
				base: { dependencies: { a: "^1.0.0", b: "^1.0.0" } },
				head: {
					dependencies: {
						a: "^1.0.0",
						b: "^2.0.0",
						c: "^1.0.0",
						d: "workspace:*",
					},
					devDependencies: { e: "npm:f@1" },
				},
			}),
		).toEqual([
			{ name: "b", spec: "^2.0.0" },
			{ name: "c", spec: "^1.0.0" },
			{ name: "e", spec: "npm:f@1" },
		]);
	});

	it("treats every dependency of a new manifest as added", () => {
		expect(
			dependencyExistsAdded({
				base: null,
				head: { devDependencies: { a: "1.0.0" } },
			}),
		).toEqual([{ name: "a", spec: "1.0.0" }]);
	});

	it("checks a peer dependency's source too", () => {
		expect(
			dependencyExistsAdded({
				base: null,
				head: { peerDependencies: { x: "github:a/x" } },
			}),
		).toEqual([{ name: "x", spec: "github:a/x" }]);
	});

	it("keeps a spec that a same-named entry in a later section would hide", () => {
		expect(
			dependencyExistsAdded({
				base: null,
				head: {
					dependencies: { x: "github:attacker/x" },
					devDependencies: { x: "^1.0.0" },
				},
			}),
		).toEqual([
			{ name: "x", spec: "github:attacker/x" },
			{ name: "x", spec: "^1.0.0" },
		]);
	});

	it("compares each section against the same section at base", () => {
		expect(
			dependencyExistsAdded({
				base: { devDependencies: { x: "github:a/x" } },
				head: {
					dependencies: { x: "github:a/x" },
					devDependencies: { x: "github:a/x" },
				},
			}),
		).toEqual([{ name: "x", spec: "github:a/x" }]);
	});

	it("resolves an alias to the real name and range", () => {
		expect(
			dependencyExistsAddedTarget({ name: "a", spec: "npm:@b/a@^1" }),
		).toMatchObject({ name: "@b/a", spec: "^1" });
		expect(
			dependencyExistsAddedTarget({ name: "a", spec: "npm:a@1.0.0" }),
		).toEqual({ name: "a", problem: null, spec: "1.0.0" });
	});

	it("leaves an alias to another name for the registry checks on the real name", () => {
		expect(
			dependencyExistsAddedTarget({ name: "lodash", spec: "npm:lodahs@1" }),
		).toEqual({ name: "lodahs", problem: null, spec: "1" });
	});

	const direct = [
		"git:github.com/a/b",
		"git+ssh://git@github.com/a/b.git",
		"git@github.com:a/b.git",
		"github:a/b",
		"gitlab:a/b",
		"https://example.com/b.tgz",
		"a/b#semver:^1",
		"a/b",
		"jsr:@a/b@1",
		"npm:c@github:a/b",
	];

	it.each(direct)("refuses %s unless the reason quotes it", (spec) => {
		for (const reason of [null, spec, "`github:other/repo`"])
			expect(
				dependencyExistsAddedTarget({ name: "b", reason, spec }).problem,
			).toBe(
				`b installs from ${spec}: git, GitHub, URL and jsr dependencies are refused unless its dependencies-allowed.json reason quotes \`${spec}\``,
			);
	});

	it.each(direct)("passes %s when the reason quotes it", (spec) => {
		const reason = `a fork with the fix, \`${spec}\``;
		expect(
			dependencyExistsAddedTarget({ name: "b", reason, spec }).problem,
		).toBeNull();
	});

	it("lets a list entry name a quoted git spec, never a registry spec", () => {
		const listed = (spec: string) =>
			dependencyExistsAddedIsListed({ name: "b", reason: `\`${spec}\``, spec });
		expect(listed("github:a/b")).toBe(true);
		expect(listed("^1.0.0")).toBe(false);
		expect(listed("npm:c@1")).toBe(false);
		expect(listed("workspace:*")).toBe(false);
		expect(
			dependencyExistsAddedIsListed({
				name: "b",
				reason: "a fork",
				spec: "github:a/b",
			}),
		).toBe(false);
	});

	it("passes registry ranges and local specs", () => {
		for (const spec of [
			"^1.0.0",
			">=1 <2",
			"latest",
			"workspace:*",
			"file:../a",
		])
			expect(
				dependencyExistsAddedTarget({ name: "a", spec }).problem,
			).toBeNull();
	});

	it("fails a package that is not on npm", () => {
		expect(check({ packument: null })).toBe("left-pad is not on npm");
	});

	it("fails a pinned version that is not on npm", () => {
		expect(check({ spec: "9.9.9" })).toBe("left-pad@9.9.9 is not on npm");
	});

	it("fails a package first published under the release age", () => {
		expect(
			check({ packument: { time: { created: "2026-12-12T12:00:00Z" } } }),
		).toContain("under the 1440 minute minimumReleaseAge");
	});

	it("passes an old package, and a young one when the age check is skipped", () => {
		expect(check({})).toBeNull();
		expect(
			check({
				packument: { time: { created: "2026-12-12T23:59:00Z" } },
				skipAge: true,
			}),
		).toBeNull();
	});

	it("reads the release age and its exclusions from pnpm-workspace.yaml", () => {
		expect(
			dependencyExistsPolicy(
				'a: 1\nminimumReleaseAge: 1440\nminimumReleaseAgeExclude:\n  - "@n8io/baseline-*"\n  - left-pad\nb: 2\n',
			),
		).toEqual({ exclude: ["@n8io/baseline-*", "left-pad"], minutes: 1440 });
	});

	it("asks the registry for a scoped name as one path segment, and maps 404 to null", async () => {
		const urls: string[] = [];
		const fetcher = (async (url: URL) => {
			urls.push(url.href);
			return new Response("{}", { status: 404 });
		}) as unknown as typeof fetch;
		expect(
			await dependencyExistsRegistry({ fetcher, name: "@a/b" }),
		).toBeNull();
		expect(urls).toEqual(["https://registry.npmjs.org/@a%2Fb"]);
	});

	it("fetches a name once per cache", async () => {
		let calls = 0;
		const fetcher = async () => {
			calls += 1;
			return new Response("{}");
		};
		const cache = new Map();
		await Promise.all([
			dependencyExistsRegistry({ cache, fetcher, name: "left-pad" }),
			dependencyExistsRegistry({ cache, fetcher, name: "left-pad" }),
		]);
		expect(calls).toBe(1);
	});
});
