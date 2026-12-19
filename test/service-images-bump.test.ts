import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { serviceImageFiles } from "../scripts/service-image-files.ts";
import { serviceImagesRead } from "../scripts/service-images-read.ts";
import { serviceImagesRewrite } from "../scripts/service-images-rewrite.ts";

const oldDigest = "a".repeat(64);
const newDigest = "b".repeat(64);
const workflow = `    services:
      db:
        image: postgres:18@sha256:${oldDigest}
      cache:
        image: redis:8@sha256:${oldDigest}
`;

describe("service image bump", () => {
	it("reads every pinned service image in a workflow", () => {
		expect(serviceImagesRead(workflow)).toEqual([
			{ digest: oldDigest, name: "postgres", tag: "18" },
			{ digest: oldDigest, name: "redis", tag: "8" },
		]);
	});

	it("rewrites only the digests the registry now resolves differently", () => {
		const out = serviceImagesRewrite(
			workflow,
			new Map([["postgres:18", `sha256:${newDigest}`]]),
		);
		expect(out).toContain(`image: postgres:18@sha256:${newDigest}`);
		expect(out).toContain(`image: redis:8@sha256:${oldDigest}`);
	});

	it("leaves the text alone when no digest moved", () => {
		const same = new Map([
			["postgres:18", `sha256:${oldDigest}`],
			["redis:8", `sha256:${oldDigest}`],
		]);
		expect(serviceImagesRewrite(workflow, same)).toBe(workflow);
	});

	it("keeps an image the registry was not asked about", () => {
		expect(serviceImagesRewrite(workflow, new Map())).toBe(workflow);
	});

	it("reads a compose image behind the registry prefix and a quoted image in a setup", () => {
		const text = `image: \${IMAGE_REGISTRY:-}postgres:18@sha256:${oldDigest}
		"redis:8@sha256:${oldDigest}",
		container: semgrep/semgrep:1.2@sha256:${oldDigest}`;
		expect(serviceImagesRead(text)).toEqual([
			{ digest: oldDigest, name: "postgres", tag: "18" },
			{ digest: oldDigest, name: "redis", tag: "8" },
		]);
	});

	it("reads an image under a registry host and path", () => {
		expect(
			serviceImagesRead(`image: ghcr.io/flipt-io/flipt:v2@sha256:${oldDigest}`),
		).toEqual([
			{ digest: oldDigest, name: "ghcr.io/flipt-io/flipt", tag: "v2" },
		]);
	});

	// One moving pin: every place that names a service image carries the same digest, so the weekly
	// bump (which rewrites all of serviceImageFiles) cannot leave one behind.
	it("pins each service image to one digest across every file the bump rewrites", () => {
		const root = resolve(import.meta.dirname, "..");
		const digests = new Map<string, Map<string, string[]>>();
		for (const file of serviceImageFiles) {
			for (const image of serviceImagesRead(
				readFileSync(join(root, file), "utf8"),
			)) {
				const key = `${image.name}:${image.tag}`;
				const byDigest = digests.get(key) ?? new Map<string, string[]>();
				byDigest.set(image.digest, [
					...(byDigest.get(image.digest) ?? []),
					file,
				]);
				digests.set(key, byDigest);
			}
		}
		expect([...digests.keys()].sort()).toEqual([
			"ghcr.io/flipt-io/flipt:v2",
			"grafana/otel-lgtm:0.40.0",
			"postgres:18",
			"redis:8",
		]);
		const split = [...digests].filter(([, byDigest]) => byDigest.size > 1);
		expect(
			split.map(
				([key, byDigest]) => `${key}: ${JSON.stringify([...byDigest])}`,
			),
		).toEqual([]);
		for (const file of serviceImageFiles) {
			const text = readFileSync(join(root, file), "utf8");
			expect(
				serviceImagesRead(text).length,
				`${file} pins an image`,
			).toBeGreaterThan(0);
		}
	});
});
