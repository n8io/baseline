import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Packages are written one at a time, so their build and publish settings drift apart unnoticed. This reads every
// Package's tsconfig, tsdown config and manifest and names each one that left the shared shape.
const textRead = (path: string): string =>
	readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const packageDirs = readdirSync(new URL("../packages/", import.meta.url));

type Manifest = {
	devDependencies?: Record<string, string>;
	exports?: Record<string, string>;
	files?: string[];
	publishConfig?: {
		access?: string;
		exports?: Record<string, { default?: string; types?: string }>;
		registry?: string;
	};
};

type Tsconfig = {
	compilerOptions?: Record<string, unknown>;
	extends?: string;
	include?: string[];
};

const manifestRead = (dir: string): Manifest =>
	JSON.parse(textRead(`packages/${dir}/package.json`));

const tsconfigRead = (dir: string): Tsconfig =>
	JSON.parse(textRead(`packages/${dir}/tsconfig.json`));

// The built entry a source entry becomes: ./src/a.ts is ./dist/a.js, with types in ./dist/a.d.ts.
const builtOf = (source: string) => {
	const base = source.replace(/^\.\/src\//, "./dist/").replace(/\.ts$/, "");
	return { types: `${base}.d.ts`, default: `${base}.js` };
};

const failingDirs = (check: (dir: string) => boolean): string[] =>
	packageDirs.filter((dir) => !check(dir));

describe("Package consistency", () => {
	it("finds Packages", () => {
		expect(packageDirs.length).toBeGreaterThan(10);
	});

	it("builds every Package from the same tsconfig, bar the DOM lib for browser Packages", () => {
		expect(
			failingDirs((dir) => {
				const { compilerOptions = {}, ...rest } = tsconfigRead(dir);
				const { lib, ...options } = compilerOptions;
				return (
					JSON.stringify({ ...rest, options }) ===
						JSON.stringify({
							extends: "../../tsconfig.json",
							include: ["src"],
							options: { declaration: true, isolatedDeclarations: true },
						}) &&
					(lib === undefined || JSON.stringify(lib) === '["dom","esnext"]')
				);
			}),
		).toEqual([]);
	});

	it("publishes the built twin of every source export, to npmjs, publicly", () => {
		expect(
			failingDirs((dir) => {
				const { exports = {}, publishConfig = {} } = manifestRead(dir);
				const published = publishConfig.exports ?? {};
				return (
					publishConfig.access === "public" &&
					publishConfig.registry === "https://registry.npmjs.org" &&
					Object.keys(published).join() ===
						Object.keys(exports)
							.filter((key) => key !== "./test-contracts")
							.join() &&
					Object.entries(published).every(
						([key, built]) =>
							JSON.stringify(built) ===
							JSON.stringify(builtOf(exports[key] ?? "")),
					)
				);
			}),
		).toEqual([]);
	});

	it("ships only dist and the README", () => {
		expect(
			failingDirs(
				(dir) =>
					JSON.stringify(manifestRead(dir).files) ===
					JSON.stringify(["dist", "README.md"]),
			),
		).toEqual([]);
	});

	it("builds every published entry with tsdown", () => {
		expect(
			failingDirs((dir) => {
				const config = textRead(`packages/${dir}/tsdown.config.ts`);
				return Object.keys(
					manifestRead(dir).publishConfig?.exports ?? {},
				).every((key) =>
					config.includes(
						`${manifestRead(dir).exports?.[key]?.replace("./", "")}`,
					),
				);
			}),
		).toEqual([]);
	});

	it("pins one version of each dev dependency across Packages", () => {
		const versions = new Map<string, Set<string>>();
		for (const dir of packageDirs) {
			for (const [name, version] of Object.entries(
				manifestRead(dir).devDependencies ?? {},
			)) {
				if (!version.startsWith("workspace:")) {
					versions.set(name, (versions.get(name) ?? new Set()).add(version));
				}
			}
		}
		expect(
			[...versions]
				.filter(([, set]) => set.size > 1)
				.map(([name, set]) => `${name}: ${[...set].join(" vs ")}`),
		).toEqual([]);
	});
});
