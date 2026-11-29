// Re-resolves the digest of every service image pinned in the CI workflows, the Template's compose.yaml
// and the root test services' global setups (`image: name:tag@sha256:…`, or the same in a string), so
// a CVE fix in a service image reaches all of them on the weekly bump and they stay one pin. Writes
// the files in place and prints the changed ones; the workflow opens the pull request. Docker Hub
// official images only.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const serviceImageFiles = [
	".github/workflows/integration.yml",
	".github/workflows/app-ci.yml",
	"apps/app/compose.yaml",
	"test/postgres/postgres-global-setup.ts",
	"test/redis/redis-container-run.ts",
] as const;

export type ServiceImage = { digest: string; name: string; tag: string };

// After `image:` (compose may put `${IMAGE_REGISTRY:-}` before the name) or an opening quote.
const pinnedImage =
	/(?<=\bimage:\s*(?:\$\{IMAGE_REGISTRY:-\})?|")([a-z0-9.-]+):([\w.-]+)@sha256:([0-9a-f]{64})/g;

// Every pinned service image in one workflow's text.
export const serviceImagesRead = (text: string): ServiceImage[] =>
	[...text.matchAll(pinnedImage)].map((m) => ({
		digest: m[3] ?? "",
		name: m[1] ?? "",
		tag: m[2] ?? "",
	}));

// Rewrites each pinned digest that the registry now resolves differently. `resolved` maps
// `name:tag` to the current digest; an image it does not name keeps its pin.
export const serviceImagesRewrite = (
	text: string,
	resolved: Map<string, string>,
): string =>
	text.replace(pinnedImage, (whole: string) => {
		const [nameTag = "", digest = ""] = whole.split("@");
		const current = resolved.get(nameTag);
		if (current === undefined || current === digest) return whole;
		return `${nameTag}@${current}`;
	});

// The digest the registry serves for `name:tag` (`sha256:…`), read from the manifest's
// Docker-Content-Digest header. A Docker Hub official image lives under `library/`.
export const serviceDigestResolve = async ({
	name,
	tag,
}: {
	name: string;
	tag: string;
}): Promise<string> => {
	const repository = `library/${name}`;
	const tokenRes = await fetch(
		`https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repository}:pull`,
	);
	const { token } = (await tokenRes.json()) as { token: string };
	const manifest = await fetch(
		`https://registry-1.docker.io/v2/${repository}/manifests/${tag}`,
		{
			headers: {
				Accept: [
					"application/vnd.oci.image.index.v1+json",
					"application/vnd.docker.distribution.manifest.list.v2+json",
				].join(", "),
				Authorization: `Bearer ${token}`,
			},
			method: "HEAD",
		},
	);
	const digest = manifest.headers.get("docker-content-digest");
	if (
		!manifest.ok ||
		digest === null ||
		!/^sha256:[0-9a-f]{64}$/.test(digest)
	) {
		throw new Error(`no digest for ${name}:${tag} (HTTP ${manifest.status})`);
	}
	return digest;
};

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
