import { argsParse } from "../apps/app/scripts/args.ts";

// Reads the command line. Undefined when argsParse has already said why it stopped: --help, or an
// argument it refuses.
export const prPreArgsRead = (args: string[]): { base: string } | undefined => {
	const parsed = argsParse({
		args,
		options: { base: { default: "origin/main", type: "string" } },
		usage:
			"Usage: pnpm pre-pr [--base <ref>]\n\n  --base <ref>  compare against this ref (default origin/main)",
	});
	return parsed === undefined ? undefined : { base: parsed.values.base };
};
