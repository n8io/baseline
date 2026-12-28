import { describe, expect, it } from "vitest";
import {
	dependencyExistsAdded,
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

	it("resolves an alias to the real name and range", () => {
		expect(
			dependencyExistsAddedTarget({ name: "a", spec: "npm:@b/a@^1" }),
		).toMatchObject({ name: "@b/a", spec: "^1" });
		expect(
			dependencyExistsAddedTarget({ name: "a", spec: "npm:a@1.0.0" }),
		).toEqual({ name: "a", problem: null, spec: "1.0.0" });
	});

	it("fails an alias to another name", () => {
		expect(
			dependencyExistsAddedTarget({ name: "lodash", spec: "npm:lodahs@1" }),
		).toEqual({
			name: "lodahs",
			problem: "lodash installs lodahs: use the real package name",
			spec: "1",
		});
	});

	it.each([
		"git:github.com/a/b",
		"git+ssh://git@github.com/a/b.git",
		"git@github.com:a/b.git",
		"github:a/b",
		"gitlab:a/b",
		"https://example.com/b.tgz",
		"a/b#semver:^1",
		"a/b",
		"jsr:@a/b@1",
	])("refuses %s", (spec) => {
		expect(dependencyExistsAddedTarget({ name: "b", spec }).problem).toBe(
			`b installs from ${spec}: git, GitHub, URL and jsr dependencies are refused`,
		);
	});

	it("refuses a git spec even when a reason quotes it in backticks", () => {
		const quoted = { name: "b", reason: "`github:a/b`", spec: "github:a/b" };
		expect(dependencyExistsAddedTarget(quoted).problem).toContain("refused");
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
