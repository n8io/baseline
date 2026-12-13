import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { enginesRead } from "../scripts/engines-read.ts";
import { manifestsList } from "../scripts/manifests-list.ts";
import { nodeImages } from "../scripts/node-images-sync.ts";
import { nodeMajorRead } from "../scripts/node-major-read.ts";
import { nodeProseFiles } from "../scripts/node-prose-files.ts";
import { nodeProsePattern } from "../scripts/node-prose-pattern.ts";
import { nodeTypesMajorRead } from "../scripts/node-types-major-read.ts";
import { templateNodeVersion } from "../scripts/template-node-version.ts";

const root = new URL("../", import.meta.url).pathname;

// .node-version is the one place the Node version lives; every engines.node derives from it.
describe(".node-version", () => {
	it("equals the Template's apps/app/.node-version", () => {
		expect(
			readFileSync(`${root}${templateNodeVersion}`, "utf8"),
			"run `pnpm node-version-sync` to copy .node-version to apps/app/.node-version",
		).toBe(readFileSync(`${root}.node-version`, "utf8"));
	});

	it("matches engines.node in every package.json", () => {
		const major = nodeMajorRead(root);
		const wrong = manifestsList(root).flatMap((file) => {
			const found = enginesRead(readFileSync(`${root}${file}`, "utf8"));
			return found === `>=${major}`
				? []
				: [`${file}: engines.node is ${found ?? "missing"}, want >=${major}`];
		});
		expect(
			wrong,
			"run `pnpm node-version-sync` to write engines.node from .node-version",
		).toEqual([]);
	});

	it("matches the @types/node major in the root and the Template", () => {
		const major = nodeMajorRead(root);
		const wrong = ["package.json", "apps/app/package.json"].flatMap((file) => {
			const found = nodeTypesMajorRead(readFileSync(`${root}${file}`, "utf8"));
			return found === major
				? []
				: [`${file}: @types/node is ${found ?? "missing"}, want ^${major}`];
		});
		expect(
			wrong,
			"run `pnpm node-version-sync && pnpm install` to write @types/node",
		).toEqual([]);
	});

	it("says the same Node major in every Markdown file", () => {
		const major = nodeMajorRead(root);
		const wrong = nodeProseFiles(root).flatMap((file) =>
			[...readFileSync(`${root}${file}`, "utf8").matchAll(nodeProsePattern)]
				.filter(([, found]) => found !== major)
				.map(([whole]) => `${file}: "${whole}", want "Node ${major}"`),
		);
		expect(
			wrong,
			"run `pnpm node-version-sync` to rewrite Node versions in Markdown",
		).toEqual([]);
	});

	it("pins every Node Docker image to the major", () => {
		const major = nodeMajorRead(root);
		const wrong = nodeImages.flatMap(({ file, suffix }) =>
			[
				...readFileSync(`${root}${file}`, "utf8").matchAll(
					/^FROM node:(\S+?)@/gm,
				),
			]
				.filter(([, tag]) => !tag?.startsWith(`${major}-${suffix}`))
				.map(([, tag]) => `${file}: FROM node:${tag}, want ${major}-${suffix}`),
		);
		expect(
			wrong,
			"run `pnpm node-version-sync` to re-pin Node images (needs network)",
		).toEqual([]);
	});

	it("reads the Node version from .node-version in every workflow, never a literal", () => {
		const files = [".github/workflows", "apps/app/.github/workflows"].flatMap(
			(dir) =>
				readdirSync(`${root}${dir}`)
					.filter((name) => name.endsWith(".yml"))
					.map((name) => `${dir}/${name}`),
		);
		const wrong = files.flatMap((file) =>
			readFileSync(`${root}${file}`, "utf8")
				.split("\n")
				.flatMap((line, index) =>
					/^\s*node-version:/.test(line)
						? [`${file}:${index + 1}: use node-version-file: .node-version`]
						: [],
				),
		);
		expect(wrong).toEqual([]);
	});
});
