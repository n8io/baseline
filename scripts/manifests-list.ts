import { readdirSync } from "node:fs";
import { join } from "node:path";

export const manifestsList = (root: string): string[] => [
	"package.json",
	...readdirSync(join(root, "packages")).map(
		(dir) => `packages/${dir}/package.json`,
	),
	"apps/app/package.json",
];
