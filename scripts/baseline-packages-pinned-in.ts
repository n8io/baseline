// Every @n8io/baseline-* version any package.json in a rendered Project pins.
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PackageVersion } from "./baseline-packages-pinned.ts";
import { baselinePackagesPinned } from "./baseline-packages-pinned.ts";

// Workspace members (clients/cli) pin ranges the root package.json does not, so read them all.
export const baselinePackagesPinnedIn = (
	directory: string,
): PackageVersion[] => {
	const found = globSync("**/package.json", {
		cwd: directory,
		exclude: (name) => name === "node_modules",
	}).flatMap((path) => {
		const manifest = JSON.parse(
			readFileSync(join(directory, path), "utf8"),
		) as {
			dependencies?: Record<string, string>;
			devDependencies?: Record<string, string>;
		};
		return baselinePackagesPinned(
			JSON.stringify({
				dependencies: {
					...manifest.devDependencies,
					...manifest.dependencies,
				},
			}),
		).filter(({ version }) => !version.startsWith("workspace:"));
	});
	return [...new Map(found.map((p) => [`${p.name}@${p.version}`, p])).values()];
};
