/** `fantasy-golf` becomes `FANTASY_GOLF`, the prefix of the CLI's env vars. */
export const cliEnvPrefix = (name: string): string =>
	name
		.replace(/([a-z0-9])([A-Z])/g, "$1_$2")
		.replace(/\W/g, "_")
		.toUpperCase();
