import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const workflows = [
	".github/workflows/integration.yml",
	".github/workflows/app-ci.yml",
];
// The Template's compose.yaml (profile services too) and the Flipt manifest, which `image:` lines the
// weekly bump (scripts/service-image-files.ts) also rewrites.
const templateFiles = [
	"apps/app/compose.yaml",
	"apps/app/deploy/flipt/kubernetes.yaml",
];
// Every file that names an image: the above plus the Template's app manifest and Dockerfile.
const deployFiles = [
	...templateFiles,
	"apps/app/deploy/kubernetes.yaml",
	"apps/app/Dockerfile",
	".devcontainer/Dockerfile",
];
// The app's own image is a placeholder each Project fills in (`app-create` renders it).
const appImagePlaceholder = "ghcr.io/OWNER/PROJECT:TAG";

// A service image is pinned by digest, so a tag moving under the workflow cannot change what CI runs.
const imageLineOf = /^\s*image:\s*(?:\$\{IMAGE_REGISTRY:-\})?(\S+)\s*$/;
const pinnedImageOf = /^[a-z0-9./-]+:[\w.-]+@sha256:[0-9a-f]{64}$/;

describe("CI service images", () => {
	it.each([...workflows, ...templateFiles])(
		"%s pins every service image by digest",
		(file) => {
			const images = readFileSync(join(root, file), "utf8")
				.split("\n")
				.map((line) => imageLineOf.exec(line)?.[1])
				.filter((image): image is string => image !== undefined);
			expect(images.length).toBeGreaterThan(0);
			expect(images.filter((image) => !pinnedImageOf.test(image))).toEqual([]);
		},
	);

	it.each(deployFiles)(
		"%s names no third-party image without a sha256 digest",
		(file) => {
			const images = readFileSync(join(root, file), "utf8")
				.split("\n")
				.map(
					(line) =>
						/^\s*image:\s*(?:\$\{IMAGE_REGISTRY:-\})?(\S+)/.exec(line)?.[1] ??
						/^FROM\s+(\S+)/.exec(line)?.[1],
				)
				.filter((image): image is string => image !== undefined)
				.filter((image) => image !== appImagePlaceholder);
			expect(images.filter((image) => !image.includes("@sha256:"))).toEqual([]);
		},
	);

	it("pins the Flipt image in compose.yaml and its manifest to the same digest", () => {
		const digestsOf = (file: string) =>
			[
				...readFileSync(join(root, file), "utf8").matchAll(
					/flipt:v2@(sha256:\w+)/g,
				),
			].map((m) => m[1]);
		const [compose, manifest] = templateFiles.map(digestsOf);
		expect(compose).toHaveLength(1);
		expect(manifest).toEqual(compose);
	});
});
