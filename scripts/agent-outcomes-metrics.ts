// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The single definition of every agent outcome metric. Pure: no I/O, so fixture tests pin each one.

export type AgentOutcomesPr = {
	body: string;
	ciRuns: { attempt: number; conclusion: string | null; createdAt: string }[];
	commitMessage: string;
	createdAt: string;
	files: { changes: number; path: string }[];
	headRef: string;
	mergedAt: string;
	number: number;
	title: string;
};

export type AgentOutcomesMetric = {
	key: string;
	label: string;
	unit: "count" | "lines" | "minutes" | "share" | "rounds";
	// `prs` are the pull requests in the bucket, `all` every fetched one (look-ahead for reverts and fixes).
	value: (input: {
		all: AgentOutcomesPr[];
		prs: AgentOutcomesPr[];
	}) => number | null;
};

const minuteMs = 60_000;
const dayMs = 24 * 60 * minuteMs;
const failedConclusions = new Set([
	"action_required",
	"failure",
	"startup_failure",
	"timed_out",
]);

// Generated churn that says nothing about a change's size or what it touched.
const noisePathIs = (path: string): boolean =>
	path === "pnpm-lock.yaml" ||
	path.endsWith("/pnpm-lock.yaml") ||
	path === "CHANGELOG.md" ||
	path.endsWith("/CHANGELOG.md") ||
	path.startsWith(".changeset/");

const share = (
	items: AgentOutcomesPr[],
	test: (pr: AgentOutcomesPr) => boolean,
) => (items.length === 0 ? null : items.filter(test).length / items.length);

// Nearest rank: the smallest value with at least p of the values at or below it.
export const agentOutcomesMetricsPercentile = (
	values: number[],
	p: number,
): number | null => {
	if (values.length === 0) return null;
	const sorted = values.toSorted((a, b) => a - b);
	return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] ?? null;
};

const time = (iso: string) => Date.parse(iso);

const agentAuthoredIs = (pr: AgentOutcomesPr): boolean =>
	/generated with .{0,20}claude code/i.test(pr.body) ||
	/^Co-Authored-By: Claude/im.test(pr.commitMessage) ||
	/^Claude-Session:/m.test(pr.commitMessage);

// A rerun means attempt 1 did not pass: GitHub's run list shows only the latest attempt. A cancelled
// run was superseded by a newer push, so it says nothing about the change.
const ciFirstRunFailedIs = (pr: AgentOutcomesPr): boolean | null => {
	const first = pr.ciRuns
		.filter((run) => run.conclusion !== "cancelled")
		.toSorted((a, b) => time(a.createdAt) - time(b.createdAt))[0];
	if (first === undefined) return null;
	return first.attempt > 1 || failedConclusions.has(first.conclusion ?? "");
};

const revertedIs = (pr: AgentOutcomesPr, all: AgentOutcomesPr[]): boolean =>
	all.some(
		(r) =>
			time(r.mergedAt) > time(pr.mergedAt) &&
			/^(⏪\s*)?revert\b/i.test(r.title) &&
			(new RegExp(`#${pr.number}(?!\\d)`).test(`${r.title}\n${r.body}`) ||
				r.title.includes(pr.title)),
	);

const pathsOf = (pr: AgentOutcomesPr): Set<string> =>
	new Set(pr.files.map((f) => f.path).filter((path) => !noisePathIs(path)));

// A fix counts only when it lands mostly in the pull request's files: a sweep that touches half the
// repo ("fix the audit findings") shares a file with nearly every pull request and says nothing about one.
const followedUpIs = (pr: AgentOutcomesPr, all: AgentOutcomesPr[]): boolean => {
	const paths = pathsOf(pr);
	return all.some((q) => {
		if (
			q.number === pr.number ||
			time(q.mergedAt) <= time(pr.mergedAt) ||
			time(q.mergedAt) > time(pr.mergedAt) + 7 * dayMs ||
			!(/\bfix(es|ed)?\b/i.test(q.title) || q.title.includes("🐛"))
		) {
			return false;
		}
		const fixed = [...pathsOf(q)];
		return (
			fixed.filter((path) => paths.has(path)).length >= fixed.length / 2 &&
			fixed.some((path) => paths.has(path))
		);
	});
};

const sizeOf = (pr: AgentOutcomesPr): number =>
	pr.files
		.filter((f) => !noisePathIs(f.path))
		.reduce((sum, f) => sum + f.changes, 0);

const withRuns = (prs: AgentOutcomesPr[]) =>
	prs.filter((pr) => pr.ciRuns.length > 0);

export const agentOutcomesMetrics: readonly AgentOutcomesMetric[] = [
	{
		key: "merged",
		label: "PRs merged",
		unit: "count",
		value: ({ prs }) => prs.length,
	},
	{
		key: "agentShare",
		label: "Agent-authored",
		unit: "share",
		value: ({ prs }) => share(prs, agentAuthoredIs),
	},
	{
		key: "ciFirstRunFailure",
		label: "CI first-run failure",
		unit: "share",
		value: ({ prs }) => {
			const known = prs.filter((pr) => ciFirstRunFailedIs(pr) !== null);
			return share(known, (pr) => ciFirstRunFailedIs(pr) === true);
		},
	},
	{
		key: "ciRounds",
		label: "CI rounds per PR",
		unit: "rounds",
		value: ({ prs }) => {
			const runs = withRuns(prs);
			return runs.length === 0
				? null
				: runs.reduce(
						(sum, pr) => sum + pr.ciRuns.reduce((n, run) => n + run.attempt, 0),
						0,
					) / runs.length;
		},
	},
	{
		key: "revertRate",
		label: "Reverted",
		unit: "share",
		value: ({ all, prs }) => share(prs, (pr) => revertedIs(pr, all)),
	},
	{
		key: "followUpFixRate",
		label: "Fixed within 7d",
		unit: "share",
		value: ({ all, prs }) => share(prs, (pr) => followedUpIs(pr, all)),
	},
	{
		key: "leadTimeP50Minutes",
		label: "Lead time p50 (min)",
		unit: "minutes",
		value: ({ prs }) =>
			agentOutcomesMetricsPercentile(
				prs.map((pr) => (time(pr.mergedAt) - time(pr.createdAt)) / minuteMs),
				0.5,
			),
	},
	{
		key: "sizeP50",
		label: "Size p50 (lines)",
		unit: "lines",
		value: ({ prs }) => agentOutcomesMetricsPercentile(prs.map(sizeOf), 0.5),
	},
	{
		key: "sizeP90",
		label: "Size p90 (lines)",
		unit: "lines",
		value: ({ prs }) => agentOutcomesMetricsPercentile(prs.map(sizeOf), 0.9),
	},
];
