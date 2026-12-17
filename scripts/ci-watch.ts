// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Waits on a pull request's checks and says what they are doing. A check that was cancelled (a job that
// hit its time limit sends no event) counts as red; the first time it shows up, its run is re-run once.
// Usage: pnpm ci:watch <pull request number> [--repo owner/name] [--every <seconds>]
// Needs GITHUB_TOKEN, or `gh auth token` to work. Exit code 0: all green, 1: red, 2: gave up waiting.
import { execFileSync } from "node:child_process";
import { argsParse, argsUsageFail } from "../apps/app/scripts/args.ts";
import { retryUntil } from "../apps/app/scripts/retry-until.ts";

export type CiWatchCheck = {
	conclusion: string | null;
	name: string;
	status: string;
};

export type CiWatchState = "green" | "pending" | "red";

const redConclusions = new Set([
	"action_required",
	"cancelled",
	"failure",
	"startup_failure",
	"timed_out",
]);
const doneConclusions = new Set(["neutral", "skipped", "success"]);

// `pending` while any check still runs, `red` once every check finished and one did not pass; a red
// check does not wait for the rest, since the Pull request cannot merge anyway.
export const ciWatchStateRead = (checks: CiWatchCheck[]): CiWatchState => {
	if (
		checks.some(
			(c) => c.status === "completed" && redConclusions.has(c.conclusion ?? ""),
		)
	) {
		return "red";
	}
	return checks.length > 0 &&
		checks.every(
			(c) =>
				c.status === "completed" && doneConclusions.has(c.conclusion ?? ""),
		)
		? "green"
		: "pending";
};

export const ciWatchCancelledNames = (checks: CiWatchCheck[]): string[] =>
	checks
		.filter((c) => c.status === "completed" && c.conclusion === "cancelled")
		.map((c) => c.name);

export const ciWatchLineWrite = (checks: CiWatchCheck[]): string => {
	const count = (test: (c: CiWatchCheck) => boolean) =>
		checks.filter(test).length;
	const failed = checks
		.filter(
			(c) => c.status === "completed" && redConclusions.has(c.conclusion ?? ""),
		)
		.map((c) => `${c.name} (${c.conclusion})`);
	return [
		`${ciWatchStateRead(checks)}:`,
		`${count((c) => c.status === "completed" && doneConclusions.has(c.conclusion ?? ""))} passed,`,
		`${count((c) => c.status !== "completed")} running,`,
		`${failed.length} failed${failed.length > 0 ? ` [${failed.join(", ")}]` : ""}`,
	].join(" ");
};

type CiWatchApi = (path: string, init?: RequestInit) => Promise<unknown>;

const ciWatchApiCreate =
	(token: string): CiWatchApi =>
	async (path, init) => {
		const response = await fetch(new URL(path, "https://api.github.com"), {
			...init,
			headers: {
				accept: "application/vnd.github+json",
				authorization: `Bearer ${token}`,
			},
		});
		if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
		return response.status === 204 || response.status === 201
			? undefined
			: response.json();
	};

type CheckRun = CiWatchCheck & { details_url: string | null };

// A pull request's head commit, read from GitHub's answer.
const headShaRead = (pullRequest: unknown): string => {
	if (
		typeof pullRequest === "object" &&
		pullRequest !== null &&
		"head" in pullRequest &&
		typeof pullRequest.head === "object" &&
		pullRequest.head !== null &&
		"sha" in pullRequest.head &&
		typeof pullRequest.head.sha === "string"
	)
		return pullRequest.head.sha;
	throw new Error("The pull request answer has no head commit");
};

// A commit's check runs, read from GitHub's answer; each run carries the fields CheckRun names.
const checkRunsRead = (commit: unknown): CheckRun[] => {
	if (
		typeof commit === "object" &&
		commit !== null &&
		"check_runs" in commit &&
		Array.isArray(commit.check_runs)
	)
		return commit.check_runs;
	throw new Error("The commit answer has no check runs");
};

export const ciWatch = async ({
	api,
	every,
	pull,
	repo,
	write,
}: {
	api: CiWatchApi;
	every: number;
	pull: number;
	repo: string;
	write: (line: string) => void;
}): Promise<0 | 1 | 2> => {
	const rerun = new Set<string>();
	// The waits start at 10 s and double up to `every`; an hour is the limit.
	const result = await retryUntil<0 | 1>({
		attempt: async () => {
			const sha = headShaRead(await api(`/repos/${repo}/pulls/${pull}`));
			const checks = checkRunsRead(
				await api(`/repos/${repo}/commits/${sha}/check-runs?per_page=100`),
			);
			write(ciWatchLineWrite(checks));
			let reran = false;
			for (const check of checks) {
				const run = /\/actions\/runs\/(\d+)/.exec(check.details_url ?? "")?.[1];
				if (
					check.status === "completed" &&
					check.conclusion === "cancelled" &&
					run &&
					!rerun.has(run)
				) {
					rerun.add(run);
					reran = true;
					write(`re-running run ${run} once: ${check.name} was cancelled`);
					await api(`/repos/${repo}/actions/runs/${run}/rerun-failed-jobs`, {
						method: "POST",
					});
				}
			}
			const state = ciWatchStateRead(checks);
			if (!reran && state === "green") return { done: true, value: 0 };
			if (!reran && state === "red") return { done: true, value: 1 };
			return { done: false };
		},
		baseMs: Math.min(10_000, every * 1000),
		maxMs: every * 1000,
		timeoutMs: 60 * 60_000,
	});
	return result.ok ? result.value : 2;
};

const usage = `Usage: pnpm ci:watch <pull request number> [--repo owner/name] [--every <seconds>]`;

// Reads the command line. Undefined when it has already said why it stopped: --help, an argument
// argsParse refuses, or no pull request number.
export const ciWatchArgsRead = (
	args: string[],
): { every: number; pull: number; repo: string } | undefined => {
	const parsed = argsParse({
		allowPositionals: true,
		args,
		options: {
			every: { default: "60", type: "string" },
			repo: { default: "n8io/baseline", type: "string" },
		},
		usage,
	});
	if (parsed === undefined) return undefined;
	const pull = Number(parsed.positionals[0]);
	if (!Number.isInteger(pull)) {
		argsUsageFail(usage);
		return undefined;
	}
	return { every: Number(parsed.values.every), pull, repo: parsed.values.repo };
};

if (import.meta.main) {
	const args = ciWatchArgsRead(process.argv.slice(2));
	if (args !== undefined) {
		// biome-ignore lint/suspicious/noUndeclaredEnvVars: a script run by hand, outside any Turborepo task.
		const fromEnv = process.env["GITHUB_TOKEN"];
		const token =
			fromEnv ??
			execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();
		process.exitCode = await ciWatch({
			api: ciWatchApiCreate(token),
			every: args.every,
			pull: args.pull,
			repo: args.repo,
			write: (line) => console.log(`${new Date().toISOString()} ${line}`),
		});
	}
}
