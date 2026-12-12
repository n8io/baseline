// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Reads merged pull requests, their files, commit messages and CI runs, and the commits that touch the
// agent harness, through the GitHub REST API. Needs a token that can read contents, actions and pull requests.
import type { AgentOutcomesPr } from "./agent-outcomes-metrics.ts";
import type { AgentOutcomesReportChange } from "./agent-outcomes-report.ts";

// The caller names the JSON shape GitHub documents for the path.
type Api = <B>(path: string, query: Record<string, string>) => Promise<B>;

type Pull = {
	body: string | null;
	created_at: string;
	head: { ref: string };
	merge_commit_sha: string | null;
	merged_at: string | null;
	number: number;
	title: string;
	updated_at: string;
};
type MergedPull = Pull & { merged_at: string };
type Commit = {
	commit: { committer: { date: string }; message: string };
	sha: string;
};
type Run = {
	conclusion: string | null;
	created_at: string;
	head_branch: string | null;
	id: number;
	run_attempt: number;
};

const harnessPaths = [
	"AGENTS.md",
	"docs/agents",
	".claude",
	"scripts/kickoff.ts",
];
const dayMs = 24 * 3_600_000;
const pageSize = 100;
const filesConcurrency = 8;

const apiCreate =
	(token: string): Api =>
	async <B>(path: string, query: Record<string, string>): Promise<B> => {
		const url = new URL(path, "https://api.github.com");
		url.search = new URLSearchParams(query).toString();
		const response = await fetch(url, {
			headers: {
				accept: "application/vnd.github+json",
				authorization: `Bearer ${token}`,
				"x-github-api-version": "2022-11-28",
			},
		});
		if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
		// JSON.parse is typed `any`, so the caller's B needs no cast.
		return JSON.parse(await response.text());
	};

// Pages until a short page, or until `stop` says the rest is out of range. `pick` unwraps the list.
const pagesRead = async <T, B = T[]>({
	api,
	path,
	pick,
	query,
	stop,
}: {
	api: Api;
	path: string;
	pick: (body: B) => T[];
	query: Record<string, string>;
	stop?: ((page: T[]) => boolean) | null;
}): Promise<T[]> => {
	const loop = async (page: number, seen: T[]): Promise<T[]> => {
		const items = pick(
			await api<B>(path, {
				...query,
				page: String(page),
				per_page: String(pageSize),
			}),
		);
		const all = [...seen, ...items];
		return items.length < pageSize || stop?.(items) === true
			? all
			: loop(page + 1, all);
	};
	return loop(1, []);
};

const listPick = <T>(body: T[]): T[] => body;

// Runs `work` over `items`, `filesConcurrency` at a time, keeping the order.
const mapLimited = async <T, R>(
	items: T[],
	work: (item: T) => Promise<R>,
): Promise<R[]> => {
	// mutates: results is filled by index; the workers share one iterator, so each item runs once.
	const results: R[] = [];
	const entries = items.entries();
	await Promise.all(
		Array.from({ length: filesConcurrency }, async () => {
			for (const [index, item] of entries) {
				results[index] = await work(item);
			}
		}),
	);
	return results;
};

const pullsRead = ({
	api,
	repo,
	since,
	until,
}: {
	api: Api;
	repo: string;
	since: string;
	until: string;
}): Promise<MergedPull[]> =>
	pagesRead<Pull>({
		api,
		path: `/repos/${repo}/pulls`,
		pick: listPick,
		query: {
			base: "main",
			direction: "desc",
			sort: "updated",
			state: "closed",
		},
		stop: (page) => (page.at(-1)?.updated_at ?? "") < since,
	}).then((pulls) =>
		pulls.filter(
			(p): p is MergedPull =>
				p.merged_at !== null && p.merged_at >= since && p.merged_at <= until,
		),
	);

const commitsRead = ({
	api,
	path,
	repo,
	since,
	until,
}: {
	api: Api;
	path?: string | null;
	repo: string;
	since: string;
	until: string;
}): Promise<Commit[]> =>
	pagesRead<Commit>({
		api,
		path: `/repos/${repo}/commits`,
		pick: listPick,
		query: { sha: "main", since, until, ...(path ? { path } : {}) },
	});

// One query per 7-day slice: the runs API returns at most 1000 results for a filtered query.
const runsRead = async ({
	api,
	repo,
	since,
	until,
}: {
	api: Api;
	repo: string;
	since: string;
	until: string;
}): Promise<Run[]> => {
	const end = Date.parse(until);
	const slices = Array.from(
		{ length: Math.ceil((end - Date.parse(since)) / (7 * dayMs)) },
		(_, i) => Date.parse(since) + i * 7 * dayMs,
	);
	const runs = (
		await Promise.all(
			slices.map((from) =>
				pagesRead<Run, { workflow_runs: Run[] }>({
					api,
					path: `/repos/${repo}/actions/workflows/ci.yml/runs`,
					pick: (body: { workflow_runs: Run[] }) => body.workflow_runs,
					query: {
						created: `${new Date(from).toISOString()}..${new Date(Math.min(from + 7 * dayMs, end)).toISOString()}`,
						event: "pull_request",
					},
				}),
			),
		)
	).flat();
	return [...new Map(runs.map((run) => [run.id, run])).values()];
};

const changesRead = async ({
	api,
	repo,
	since,
	until,
}: {
	api: Api;
	repo: string;
	since: string;
	until: string;
}): Promise<AgentOutcomesReportChange[]> => {
	const commits = (
		await Promise.all(
			harnessPaths.map((path) =>
				commitsRead({ api, path, repo, since, until }),
			),
		)
	).flat();
	return [...new Map(commits.map((c) => [c.sha, c])).values()]
		.map((c) => ({
			date: c.commit.committer.date,
			sha: c.sha,
			title: c.commit.message.split("\n")[0] ?? "",
		}))
		.toSorted((a, b) => a.date.localeCompare(b.date));
};

// Merged pull requests from `since` to `until` (ISO strings) with their files, merge commit message
// and CI runs, plus the commits in that window that touch the harness.
export const agentOutcomesFetch = async ({
	repo,
	since,
	token,
	until,
}: {
	repo: string;
	since: string;
	token: string;
	until: string;
}): Promise<{
	changes: AgentOutcomesReportChange[];
	prs: AgentOutcomesPr[];
}> => {
	const api = apiCreate(token);
	const range = { api, repo, since, until };
	const [pulls, commits, runs, changes] = await Promise.all([
		pullsRead(range),
		commitsRead(range),
		// A pull request merged early in the window may have opened before it; its first runs count too.
		runsRead({
			...range,
			since: new Date(Date.parse(since) - 14 * dayMs).toISOString(),
		}),
		changesRead(range),
	]);
	const messages = new Map(commits.map((c) => [c.sha, c.commit.message]));
	const prs = await mapLimited(pulls, async (pull) => {
		const files = await pagesRead<{ changes: number; filename: string }>({
			api,
			path: `/repos/${repo}/pulls/${pull.number}/files`,
			pick: listPick,
			query: {},
		});
		const mergedAt = pull.merged_at;
		return {
			body: pull.body ?? "",
			// Reruns keep their run's created_at, so a run belongs to the pull request open at its start.
			ciRuns: runs
				.filter(
					(run) =>
						run.head_branch === pull.head.ref &&
						run.created_at >= pull.created_at &&
						run.created_at <= mergedAt,
				)
				.map((run) => ({
					attempt: run.run_attempt,
					conclusion: run.conclusion,
					createdAt: run.created_at,
				})),
			commitMessage: messages.get(pull.merge_commit_sha ?? "") ?? "",
			createdAt: pull.created_at,
			files: files.map((f) => ({ changes: f.changes, path: f.filename })),
			headRef: pull.head.ref,
			mergedAt,
			number: pull.number,
			title: pull.title,
		};
	});
	return { changes, prs };
};
