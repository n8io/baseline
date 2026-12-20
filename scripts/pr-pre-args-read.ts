import { argsParse } from "../apps/app/scripts/args.ts";

// Reads the command line. Undefined when argsParse has already said why it stopped: --help, or an
// argument it refuses.
export const prPreArgsRead = (
	args: string[],
): { base: string; bodyFile: string; title: string } | undefined => {
	const parsed = argsParse({
		args,
		options: {
			base: { default: "origin/main", type: "string" },
			"body-file": { default: "", type: "string" },
			title: { default: "", type: "string" },
		},
		usage:
			"Usage: pnpm pre-pr [--base <ref>] [--body-file <path>] [--title <title>]\n\n  --base <ref>        compare against this ref (default origin/main)\n  --body-file <path>  also run the pull request body checks (risk tier, evidence, removed tests, bug fix test) on this file; needs --title\n  --title <title>     the pull request title, for the bug fix check",
	});
	return parsed === undefined
		? undefined
		: {
				base: parsed.values.base,
				bodyFile: parsed.values["body-file"],
				title: parsed.values.title,
			};
};
