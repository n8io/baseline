import { readFileSync } from "node:fs";
import { join } from "node:path";

export const templateMajorRead = (root: string): number => {
	const { version } = JSON.parse(
		readFileSync(join(root, "apps/app/package.json"), "utf8"),
	) as { version: string };
	return Number(version.split(".")[0]);
};
