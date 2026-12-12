// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Markdown for the agent outcomes report. Pure: the metrics come from agent-outcomes-metrics.ts.
import {
	type AgentOutcomesMetric,
	type AgentOutcomesPr,
	agentOutcomesMetrics,
} from "./agent-outcomes-metrics.ts";

export type AgentOutcomesReportChange = {
	date: string;
	sha: string;
	title: string;
};

const dayMs = 24 * 3_600_000;
const weekMs = 7 * dayMs;
const harnessWindowMs = 14 * dayMs;
const harnessKeys = [
	"ciFirstRunFailure",
	"ciRounds",
	"revertRate",
	"followUpFixRate",
	"leadTimeP50Hours",
	"sizeP50",
];

// 1970-01-01 was a Thursday, so Monday weeks start 4 days after the epoch's multiples of 7.
export const agentOutcomesReportWeekStart = (ms: number): number =>
	Math.floor((ms - 4 * dayMs) / weekMs) * weekMs + 4 * dayMs;

const dateLabel = (ms: number): string =>
	new Date(ms).toISOString().slice(0, 10);

const cell = (metric: AgentOutcomesMetric, value: number | null): string => {
	if (value === null) return "–";
	if (metric.unit === "share") return `${Math.round(value * 100)}%`;
	if (metric.unit === "hours" || metric.unit === "rounds") {
		return value.toFixed(1);
	}
	return String(Math.round(value));
};

const mergedBetween = ({
	from,
	prs,
	to,
}: {
	from: number;
	prs: AgentOutcomesPr[];
	to: number;
}) =>
	prs.filter((pr) => {
		const at = Date.parse(pr.mergedAt);
		return at >= from && at < to;
	});

const tableLine = (cells: string[]) => `| ${cells.join(" | ")} |`;

export const agentOutcomesReportHeader = (): string =>
	[
		tableLine(["Week", ...agentOutcomesMetrics.map((m) => m.label)]),
		tableLine(["---", ...agentOutcomesMetrics.map(() => "---:")]),
	].join("\n");

// One table row for the week starting at `weekStart`, labelled with its Monday.
export const agentOutcomesReportWeekRow = ({
	all,
	label,
	prs,
	weekStart,
}: {
	all: AgentOutcomesPr[];
	label?: string | null;
	prs: AgentOutcomesPr[];
	weekStart: number;
}): string => {
	const bucket = mergedBetween({
		from: weekStart,
		prs,
		to: weekStart + weekMs,
	});
	return tableLine([
		label ?? dateLabel(weekStart),
		...agentOutcomesMetrics.map((m) => cell(m, m.value({ all, prs: bucket }))),
	]);
};

// The latest settled week: ended at least 7 days ago, so its reverts and follow-up fixes have landed.
export const agentOutcomesReportWeekLatest = (now: number): number =>
	agentOutcomesReportWeekStart(now) - 2 * weekMs;

export const agentOutcomesReportWeeks = ({
	all,
	now,
	prs,
}: {
	all: AgentOutcomesPr[];
	now: number;
	prs: AgentOutcomesPr[];
}): string => {
	const first = agentOutcomesReportWeekStart(
		Math.min(now, ...prs.map((pr) => Date.parse(pr.mergedAt))),
	);
	const count = (agentOutcomesReportWeekStart(now) - first) / weekMs + 1;
	const rows = Array.from({ length: count }, (_, i) => {
		const start = first + i * weekMs;
		// Reverts and follow-up fixes of this week's PRs are still landing.
		const provisional = start + 2 * weekMs > now;
		return agentOutcomesReportWeekRow({
			all,
			label: `${dateLabel(start)}${provisional ? " *" : ""}`,
			prs,
			weekStart: start,
		});
	});
	return [
		agentOutcomesReportHeader(),
		...rows,
		"",
		"\\* Provisional: reverts and follow-up fixes can still land for this week's PRs.",
	].join("\n");
};

export const agentOutcomesReportHarness = ({
	all,
	changes,
	now,
	prs,
}: {
	all: AgentOutcomesPr[];
	changes: AgentOutcomesReportChange[];
	now: number;
	prs: AgentOutcomesPr[];
}): string => {
	const metrics = agentOutcomesMetrics.filter((m) =>
		harnessKeys.includes(m.key),
	);
	const rows = changes.map((change) => {
		const at = Date.parse(change.date);
		const before = mergedBetween({ from: at - harnessWindowMs, prs, to: at });
		// The after window excludes the change's own instant and includes its last millisecond.
		const after = mergedBetween({
			from: at + 1,
			prs,
			to: at + harnessWindowMs + 1,
		});
		const open = at + harnessWindowMs > now;
		const title = (change.title.split("\n")[0] ?? "").replaceAll("|", "\\|");
		return tableLine([
			dateLabel(at),
			title,
			...metrics.map((m) => {
				const b = cell(m, m.value({ all, prs: before }));
				const a = cell(m, m.value({ all, prs: after }));
				return `${b} → ${a}`;
			}),
			open ? "after window open" : "",
		]);
	});
	return [
		tableLine(["Date", "Change", ...metrics.map((m) => m.label), "Note"]),
		tableLine(["---", "---", ...metrics.map(() => "---:"), "---"]),
		...rows,
	].join("\n");
};

const cellsOf = (line: string): string[] =>
	line
		.slice(1, -1)
		.split(" | ")
		.map((c) => c.replace(/^\s+|\s+$/g, ""));

// Pads a markdown table the way biome formats it (the repo's format check fails on a ragged one):
// every column as wide as its widest cell, right-aligned where the separator ends in a colon.
const tableAlign = (lines: string[]): string[] => {
	const rows = lines.map(cellsOf);
	const right = (rows[1] ?? []).map((c) => c.endsWith(":"));
	const widths = (rows[0] ?? []).map((_, col) =>
		Math.max(3, ...rows.map((r, i) => (i === 1 ? 0 : (r[col] ?? "").length))),
	);
	return rows.map((r, i) =>
		tableLine(
			widths.map((w, col) => {
				const text = r[col] ?? "";
				if (i === 1)
					return right[col] ? `${"-".repeat(w - 1)}:` : "-".repeat(w);
				return right[col] ? text.padStart(w) : text.padEnd(w);
			}),
		),
	);
};

// Adds `row` to the table that closes `fileText`, unless the week's label is already there.
export const agentOutcomesReportAppend = ({
	fileText,
	label,
	row,
}: {
	fileText: string;
	label: string;
	row: string;
}): string => {
	if (fileText.includes(`| ${label} `)) return fileText;
	const lines = fileText.trimEnd().split("\n");
	const start = lines.findLastIndex((l) => !l.startsWith("|")) + 1;
	return `${[...lines.slice(0, start), ...tableAlign([...lines.slice(start), row])].join("\n")}\n`;
};
