import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	mkdirSync,
	mkdtempDisposableSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./node-version-require.ts"], { query: "?raw" });

// The copy resolves `semver` from its own folder, so the folder links the one this checkout installed.
const semverFolder = dirname(
	createRequire(import.meta.url).resolve("semver/package.json"),
);

const guard = new URL("./node-version-require.ts", import.meta.url).pathname;

// The guard beside a package.json that asks for `node`; returns what a script preloading it does.
const scriptRun = (node: string) => {
	using folder = mkdtempDisposableSync(join(tmpdir(), "node-version-"));
	mkdirSync(join(folder.path, "scripts"));
	writeFileSync(
		join(folder.path, "package.json"),
		JSON.stringify({ engines: { node }, type: "module" }),
	);
	const copy = join(folder.path, "scripts/node-version-require.ts");
	copyFileSync(guard, copy);
	mkdirSync(join(folder.path, "node_modules"));
	symlinkSync(semverFolder, join(folder.path, "node_modules/semver"), "dir");
	return spawnSync(
		process.execPath,
		["--import", copy, "-e", "console.log('ran')"],
		{ encoding: "utf8" },
	);
};

describe("node-version-require", () => {
	it("lets a script run on the Node the engines field asks for", () => {
		const run = scriptRun(">=26");

		expect(run.status).toBe(0);
		expect(run.stdout).toBe("ran\n");
	});

	it("stops a script on an older Node and names both versions", () => {
		const run = scriptRun(">=99");

		expect(run.status).toBe(1);
		expect(run.stdout).toBe("");
		expect(run.stderr).toBe(
			`This script needs Node 99, found ${process.versions.node}.\n`,
		);
	});
});
