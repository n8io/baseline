// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The command line the pull request body checks share: the base ref, the head ref, and the title and body of the
// pull request, passed as `--title=<title>` so a value starting with `-` still reads as a value. A check uses the
// ones it needs. Undefined when argsParse has already said why it stopped: --help, or an argument it refuses.
import { argsParse } from "../apps/app/scripts/args.ts";

export const prArgsRead = ({
	args,
	usage,
}: {
	args: string[];
	usage: string;
}): { base: string; body: string; head: string; title: string } | undefined =>
	argsParse({
		args,
		options: {
			base: { default: "origin/main", type: "string" },
			body: { default: "", type: "string" },
			head: { default: "HEAD", type: "string" },
			title: { default: "", type: "string" },
		},
		usage,
	})?.values;
