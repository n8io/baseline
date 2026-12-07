// The folder the person ran the command in: pnpm runs a script from the monorepo root.
export const directoryStart = (): string =>
	// biome-ignore lint/suspicious/noUndeclaredEnvVars: pnpm sets it; turbo never runs app-create
	process.env["INIT_CWD"] ?? process.cwd();
