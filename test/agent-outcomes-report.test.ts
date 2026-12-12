import { describe, expect, it } from "vitest";
import type { AgentOutcomesPr } from "../scripts/agent-outcomes-metrics.ts";
import {
	agentOutcomesReportAppend,
	agentOutcomesReportHarness,
	agentOutcomesReportHeader,
	agentOutcomesReportWeekLatest,
	agentOutcomesReportWeekRow,
	agentOutcomesReportWeekStart,
	agentOutcomesReportWeeks,
} from "../scripts/agent-outcomes-report.ts";

const pr = (mergedAt: string, number: number): AgentOutcomesPr => ({
	body: "",
	ciRuns: [],
	commitMessage: "",
	createdAt: mergedAt,
	files: [{ changes: 10, path: `src/${number}.ts` }],
	headRef: `b${number}`,
	mergedAt,
	number,
	title: `PR ${number}`,
});

const at = (iso: string) => Date.parse(iso);

describe("agentOutcomesReportWeekStart", () => {
	it("starts a week on Monday 00:00 UTC", () => {
		expect(agentOutcomesReportWeekStart(at("2026-01-11T23:59:59Z"))).toBe(
			at("2026-01-05T00:00:00Z"),
		);
		expect(agentOutcomesReportWeekStart(at("2026-01-12T00:00:00Z"))).toBe(
			at("2026-01-12T00:00:00Z"),
		);
	});
});

describe("agentOutcomesReportWeeks", () => {
	const prs = [
		pr("2026-01-11T23:59:59Z", 1),
		pr("2026-01-12T00:00:00Z", 2),
		pr("2026-01-13T00:00:00Z", 3),
	];
	const table = agentOutcomesReportWeeks({
		all: prs,
		now: at("2026-01-30T00:00:00Z"),
		prs,
	});

	it("buckets on Monday boundaries, oldest first", () => {
		const rows = table.split("\n").filter((l) => /^\| 2026/.test(l));
		expect(rows[0]).toMatch(/^\| 2026-01-05 \| 1 \|/);
		expect(rows[1]).toMatch(/^\| 2026-01-12 \| 2 \|/);
	});

	it("marks a week provisional until a further week has passed", () => {
		expect(table).toContain("| 2026-01-19 *");
		expect(table).toContain("| 2026-01-12 |");
		expect(table).toContain("\\* Provisional");
		expect(table).toContain("| – |");
	});
});

describe("agentOutcomesReportHarness", () => {
	// Sizes 10, 20, 1000, 40, 50 lines: the Size p50 cell shows which pull requests each window took.
	const prs = [
		pr("2026-01-01T00:00:00Z", 1),
		pr("2026-01-09T00:00:00Z", 2),
		pr("2026-01-10T00:00:00Z", 3),
		pr("2026-01-10T12:00:00Z", 4),
		pr("2026-01-24T00:00:00Z", 5),
	].map((p) => ({
		...p,
		files: [{ changes: p.number === 3 ? 1000 : p.number * 10, path: "a.ts" }],
	}));
	const change = {
		date: "2026-01-10T00:00:00Z",
		sha: "abc",
		title: "Tune | agents\nbody",
	};
	const render = (now: string) =>
		agentOutcomesReportHarness({
			all: prs,
			changes: [change],
			now: at(now),
			prs,
		});

	it("compares the 2 weeks before with the 2 weeks after", () => {
		const row = render("2026-02-20T00:00:00Z").split("\n").at(-1) as string;
		expect(row).toContain("| 2026-01-10 | Tune \\| agents |");
		// Before: PR 1 and 2, after: PR 4 and, on the 24th, PR 5 (3 merged at the instant of the change).
		expect(row).toContain("| 10 → 40 |");
		expect(row).not.toContain("after window open");
	});

	it("marks a change whose after window is still open", () => {
		expect(render("2026-01-20T00:00:00Z")).toContain("after window open");
	});
});

describe("agent log", () => {
	const row = agentOutcomesReportWeekRow({
		all: [pr("2026-01-06T00:00:00Z", 1)],
		prs: [pr("2026-01-06T00:00:00Z", 1)],
		weekStart: at("2026-01-05T00:00:00Z"),
	});
	const doc = `# Log\n\n${agentOutcomesReportHeader()}\n`;

	it("picks the week that ended at least 7 days ago", () => {
		expect(agentOutcomesReportWeekLatest(at("2026-01-14T00:00:00Z"))).toBe(
			at("2025-12-29T00:00:00Z"),
		);
	});

	it("appends a week once", () => {
		const once = agentOutcomesReportAppend({
			fileText: doc,
			label: "2026-01-05",
			row,
		});
		expect(once).toContain(row.split("|")[1]?.trim());
		expect(once.trimEnd().split("\n").at(-1)).toMatch(/^\| 2026-01-05 +\|/);
		expect(
			agentOutcomesReportAppend({ fileText: once, label: "2026-01-05", row }),
		).toBe(once);
	});

	it("writes a row with the header's columns", () => {
		const cells = (line: string) => line.split("|").length;
		expect(cells(row)).toBe(
			cells(agentOutcomesReportHeader().split("\n")[0] as string),
		);
	});
});
