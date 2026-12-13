import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodeImageDigest } from "./node-image-digest.ts";

// Each Dockerfile that builds on Node, with the tag suffix its FROM lines use.
export const nodeImages = [
	{ file: "apps/app/Dockerfile", suffix: "alpine" },
	{ file: ".devcontainer/Dockerfile", suffix: "bookworm-slim" },
] as const;

const fromPattern = (suffix: string): RegExp =>
	new RegExp(`^(FROM node:)\\d+-${suffix}@sha256:[0-9a-f]{64}`, "gm");

// Re-pins every Node FROM to the current digest of node:<major>-<suffix>.
export const nodeImagesSync = async (
	root: string,
	major: string,
): Promise<void> => {
	for (const { file, suffix } of nodeImages) {
		const path = join(root, file);
		const text = readFileSync(path, "utf8");
		const tag = `${major}-${suffix}`;
		const next = text.replace(
			fromPattern(suffix),
			`$1${tag}@${await nodeImageDigest(tag)}`,
		);
		if (next !== text) writeFileSync(path, next);
	}
};
