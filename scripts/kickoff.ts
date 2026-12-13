// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Prints the kickoff for a ticket thread, so the standing text is never retyped.
// Usage: pnpm kickoff <issue number> --title <title> [--repo owner/name] [--context <path>]
//   [--owns <files>] [--gates <text>] [--size <lines>]
import { argsParse, argsUsageFail } from "../apps/app/scripts/args.ts";
import {
	kickoffOpenPullsFind,
	kickoffOpenPullsRead,
} from "./kickoff-open-pulls.ts";

export type KickoffInput = {
	context: string | null;
	gates: string;
	issue: number;
	owns: string | null;
	repo: string;
	size: number;
	title: string;
};

// The model rule is Nate's, set 2026-11-20: cheapest model that does the step well, never Fable.
export const kickoffWrite = (input: KickoffInput): string =>
	[
		"You are a ticket worker. Invoke the ticket-worker skill and follow it.",
		`Issue: ${input.repo}#${input.issue} "${input.title}". Already claimed. The issue body is the full ticket, including acceptance.`,
		input.context
			? `Context pack: ${input.context} (read all of it).`
			: "Context pack: none; the issue body and the repository's AGENTS.md are enough.",
		"Model: Haiku for search and mechanical edits, Sonnet for the work and one review of the diff, Opus only for a genuinely hard call. Never Fable. Apply this to every subagent.",
		"First: check that no open pull request names this issue and that no other thread has claimed it; if one does, stop and say so.",
		input.owns ? `Owns: ${input.owns}.` : null,
		`Size budget: about ${input.size} changed non-generated lines; over that, stop and propose a split.`,
		"Rules: a bug fix starts with a committed failing test that you never edit afterwards. Caps: at most 3 CI-fix rounds on one failure, then stop and hand to Nate with the evidence; after 2 failed corrections restart in a fresh session. Run the changed code before saying done. Details: docs/agents/workflow.md.",
		`Gates: ${input.gates}. Run \`pnpm pre-pr\` before opening the pull request. Never skip or bypass a check. Squash merge once CI is green, or turn on auto-merge.`,
		"Finish: reply in your thread with the pull request link, what changed and CI rounds.",
	]
		.filter((line): line is string => line !== null)
		.join("\n");

const usage = `Usage: pnpm kickoff <issue number> --title <title> [--repo owner/name] [--context <path>] [--owns <files>] [--gates <text>] [--size <lines>]`;

// Reads the command line. Undefined when it has already said why it stopped: --help, an argument
// argsParse refuses, or no issue number or title.
export const kickoffArgsRead = (args: string[]): KickoffInput | undefined => {
	const parsed = argsParse({
		allowPositionals: true,
		args,
		options: {
			context: { type: "string" },
			gates: {
				default: "pnpm check and the tests pass, CI fully green",
				type: "string",
			},
			owns: { type: "string" },
			repo: { default: "n8io/baseline", type: "string" },
			size: { default: "1500", type: "string" },
			title: { type: "string" },
		},
		usage,
	});
	if (parsed === undefined) return undefined;
	const issue = Number(parsed.positionals[0]);
	const { values } = parsed;
	if (!Number.isInteger(issue) || !values.title) {
		argsUsageFail(usage);
		return undefined;
	}
	return {
		context: values.context ?? null,
		gates: values.gates,
		issue,
		owns: values.owns ?? null,
		repo: values.repo,
		size: Number(values.size),
		title: values.title,
	};
};

// Lines naming the open pull requests that already reference the issue; empty when the issue is free.
export const kickoffConflicts = (
	input: KickoffInput,
	pulls: Parameters<typeof kickoffOpenPullsFind>[0],
): string[] =>
	kickoffOpenPullsFind(pulls, input).map(
		(pull) =>
			`${pull.html_url} (#${pull.number}) already references #${input.issue}`,
	);

if (import.meta.main) {
	const input = kickoffArgsRead(process.argv.slice(2));
	if (input !== undefined) {
		const conflicts = kickoffConflicts(input, kickoffOpenPullsRead(input.repo));
		if (conflicts.length > 0) {
			for (const line of conflicts) console.error(`fail: ${line}`);
			process.exitCode = 1;
		} else {
			console.log(kickoffWrite(input));
		}
	}
}
