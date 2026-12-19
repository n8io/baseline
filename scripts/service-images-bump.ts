// Re-resolves the digest of every service image pinned in the CI workflows, the Template's compose.yaml
// and the root test services' global setups (`image: name:tag@sha256:…`, or the same in a string), so
// a CVE fix in a service image reaches all of them on the weekly bump and they stay one pin. Writes
// the files in place and prints the changed ones; the workflow opens the pull request. Docker Hub
// images only (and Flipt's, from ghcr.io/flipt-io/flipt; grafana/otel-lgtm is the one namespaced Docker Hub image).
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serviceDigestResolve } from "./service-digest-resolve.ts";
import { serviceImageFiles } from "./service-image-files.ts";
import { type ServiceImage, serviceImagesRead } from "./service-images-read.ts";
import { serviceImagesRewrite } from "./service-images-rewrite.ts";

const main = async (): Promise<void> => {
	const root = resolve(import.meta.dirname, "..");
	const images = new Map<string, ServiceImage>();
	for (const file of serviceImageFiles) {
		for (const image of serviceImagesRead(
			readFileSync(join(root, file), "utf8"),
		)) {
			images.set(`${image.name}:${image.tag}`, image);
		}
	}
	const resolved = new Map<string, string>();
	for (const [key, image] of images) {
		resolved.set(key, await serviceDigestResolve(image));
	}
	for (const file of serviceImageFiles) {
		const path = join(root, file);
		const before = readFileSync(path, "utf8");
		const after = serviceImagesRewrite(before, resolved);
		if (after !== before) {
			writeFileSync(path, after);
			console.log(`changed ${file}`);
		}
	}
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await main();
}
