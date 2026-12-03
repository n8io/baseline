import { cliEnvPrefix } from "./cli-env-prefix.ts";
import { cliLoginTokenRead } from "./cli-login.ts";

/**
 * The token a command sends: `--token`, then `<NAME>_TOKEN`, then the stored login for `url`.
 * `--token` still works but warns, since the process list and shell history show it.
 */
export const cliTokenRead = async ({
	name,
	options,
	url,
}: {
	name: string;
	options: Record<string, unknown>;
	url: string;
}): Promise<string | undefined> => {
	const fromEnv = process.env[`${cliEnvPrefix(name)}_TOKEN`];
	if (typeof options["token"] === "string") {
		process.stderr.write(
			`Warning: --token is visible in the process list and shell history. Set ${cliEnvPrefix(name)}_TOKEN or run \`${name} login\` instead.\n`,
		);
		return options["token"];
	}
	if (fromEnv !== undefined && fromEnv !== "") return fromEnv;
	return cliLoginTokenRead({ name, url });
};
