// The env a test or script gives a child process it spawns. Not a command: importing it runs nothing.
// Only this file spells __VARLOCK_ENV (lint-plugins/varlock-env.grit).

// The parent's env with `overrides` on top. It clears __VARLOCK_ENV: left set, the child reuses the
// parent's resolved varlock env instead of loading its own, and every override of an item varlock
// resolves (DATABASE_URL, APP_ENV, ...) loses to the parent's value.
export const childEnvCreate = (
	overrides: Record<string, string | undefined> = {},
): NodeJS.ProcessEnv => ({
	...process.env,
	__VARLOCK_ENV: undefined,
	...overrides,
});
