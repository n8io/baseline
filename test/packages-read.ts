import { readdirSync, readFileSync } from "node:fs";

// The Package folders, and a file under the repository root as text, for the tests that read every Package.
export const packagesReadDirs = readdirSync(
	new URL("../packages/", import.meta.url),
);

export const packagesReadText = (path: string): string =>
	readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
