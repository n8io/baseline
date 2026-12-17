// Preloaded by the first `node` call of every package.json script that starts with one (`node
// --import ./scripts/node-version-require.ts`; structure.test.ts holds that), so an older Node stops
// with what it needs before it loads a script it cannot run: a preload is evaluated before the
// script's imports are parsed. The calls after `&&` run only once it passed. It uses only what
// Node 22 can run.
import { readFileSync } from "node:fs";
import semver from "semver";

const { engines } = JSON.parse(
	readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { engines: { node: string } };
const found = process.versions.node;

if (!semver.satisfies(found, engines.node)) {
	console.error(
		`This script needs Node ${semver.minVersion(engines.node)?.major}, found ${found}.`,
	);
	process.exit(1);
}
