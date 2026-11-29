// The env a test or script gives a child process it spawns. Not a command: importing it runs nothing.
// Only this file spells __VARLOCK_ENV (lint-plugins/varlock-env.grit).

import { resolve } from "node:path";

// Node's compile cache for the children, under node_modules so it is gitignored and goes with it. It
// caches the compile of the modules a child loads at boot (about 150 ms of a boot on this machine).
const compileCache = resolve(
	import.meta.dirname,
	"../node_modules/.cache/node-compile",
);

// The parent's env with `overrides` on top. It clears __VARLOCK_ENV: left set, the child reuses the
// parent's resolved varlock env instead of loading its own, and every override of an item varlock
// resolves (DATABASE_URL, APP_ENV, ...) loses to the parent's value.
export const childEnvCreate = (
	overrides: Record<string, string | undefined> = {},
): NodeJS.ProcessEnv => ({
	...process.env,
	NODE_COMPILE_CACHE: compileCache,
	__VARLOCK_ENV: undefined,
	...overrides,
});
