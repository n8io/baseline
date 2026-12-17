import { readFileSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";

export const templateMajorRead = (root: string): number => {
	const { version }: { version: string } = JSON.parse(
		readFileSync(join(root, "apps/app/package.json"), "utf8"),
	);
	return semver.major(version);
};
