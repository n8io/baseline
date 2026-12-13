import { setTimeout } from "node:timers/promises";
import { processRun } from "../apps/app/scripts/process-run.ts";

type GhAsk = (args: string[]) => Promise<string>;

const ghAsk: GhAsk = async (args) => processRun({ command: "gh", args }).trim();

type Poll = {
	ask: GhAsk;
	intervalMs: number;
	limit: number;
	repository: string;
};

// Runs the dispatch until it takes; the message to give when it never does, else null.
const dispatchTry = async ({
	ask,
	intervalMs,
	limit,
	page,
	repository,
}: Poll & { page: string }): Promise<string | null> => {
	for (let attempt = 1; ; attempt++) {
		try {
			await ask([
				"workflow",
				"run",
				"ci.yml",
				"--repo",
				repository,
				"--ref",
				"main",
			]);
			return null;
		} catch (error) {
			if (
				attempt === Math.min(limit, 10) ||
				/workflow_dispatch/.test(String(error))
			) {
				return `Could not start CI on main; run it from ${page}`;
			}
			await setTimeout(intervalMs);
		}
	}
};

// The URL of the run the dispatch started, once the list shows it; null when it never does.
const runUrlPoll = async ({
	ask,
	intervalMs,
	limit,
	repository,
	since,
}: Poll & { since: string }): Promise<string | null> => {
	for (let attempt = 1; attempt <= limit; attempt++) {
		try {
			const url = await ask([
				"run",
				"list",
				"--repo",
				repository,
				"--workflow",
				"ci.yml",
				"--event",
				"workflow_dispatch",
				"--limit",
				"5",
				"--json",
				"url,createdAt",
				"--jq",
				`map(select(.createdAt >= "${since}")) | .[0].url // empty`,
			]);
			if (url !== "") return url;
		} catch {
			// The list is not up yet; ask again.
		}
		if (attempt < limit) await setTimeout(intervalMs);
	}
	return null;
};

// Dispatches ci.yml on main and prints the new run's URL. GitHub indexes a new repository's
// workflows a few seconds after the push, so a missing workflow is retried (a ci.yml without
// workflow_dispatch, a release before it had one, is not), and the run takes a few more seconds to
// show in the list, so the list is polled. Only a failed dispatch says CI did not start.
export const ciDispatch = async ({
	attempts,
	gh,
	intervalMs,
	repository,
}: {
	attempts?: number | null;
	gh?: GhAsk | null;
	intervalMs?: number | null;
	repository: string;
}): Promise<string> => {
	const ask = gh ?? ghAsk;
	const limit = attempts ?? 20;
	const page = new URL(
		`${repository}/actions/workflows/ci.yml`,
		"https://github.com/",
	).href;
	const since = new Date(Date.now() - 60_000).toISOString().slice(0, 19);
	const wait = intervalMs ?? 3_000;
	const failure = await dispatchTry({
		ask,
		intervalMs: wait,
		limit,
		page,
		repository,
	});
	if (failure !== null) return failure;
	const url = await runUrlPoll({
		ask,
		intervalMs: wait,
		limit,
		repository,
		since,
	});
	if (url !== null) return `CI is running on main: ${url}`;
	return `CI was started on main; its run has not shown up in the list yet, find it at ${page}`;
};
