import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auditList } from "../scripts/audit-list.ts";
import { auditReportWrite } from "../scripts/audit-report-write.ts";
import { auditWorkflowCronRead } from "../scripts/audit-workflow-cron-read.ts";
import { auditWorkflowMaxAge } from "../scripts/audit-workflow-max-age.ts";
import { auditWorkflowProblem } from "../scripts/audit-workflow-problem.ts";
import { auditWorkflowsList } from "../scripts/audit-workflows-list.ts";

const hour = 60 * 60 * 1000;

describe("nightly audits", () => {
	it("lists audit scripts that exist and that the nightly workflow runs", () => {
		const workflow = readFileSync(
			new URL("../.github/workflows/audit-nightly.yml", import.meta.url),
			"utf8",
		);

		expect(
			auditList.filter(
				({ script }) => !existsSync(new URL(`../${script}`, import.meta.url)),
			),
		).toEqual([]);
		expect(workflow).toContain("scripts/audit-nightly.ts");
	});

	it("reports a pass in one line and each failure with its fail lines", () => {
		expect(auditReportWrite([{ name: "a", ok: true, output: "" }])).toContain(
			"Every nightly audit passed.",
		);
		const report = auditReportWrite([
			{ name: "a", ok: true, output: "" },
			{ name: "b", ok: false, output: "note\nfail: x is gone\n1 gone" },
		]);

		expect(report).toContain("1 of 2 nightly audits failed");
		expect(report).toContain("| b | FAIL |");
		expect(report).toContain("fail: x is gone");
		expect(report).not.toContain("note");
	});

	it("allows a day and a half to a daily cron, eight days to a weekly one", () => {
		expect(auditWorkflowMaxAge("17 7 * * *")).toBe(36 * hour);
		expect(auditWorkflowMaxAge("17 7 * * 1")).toBe(8 * 24 * hour);
		expect(auditWorkflowMaxAge("17 7 1 * *")).toBe(32 * 24 * hour);
		expect(
			auditWorkflowCronRead('on:\n  schedule:\n    - cron: "43 7 * * *"\n'),
		).toBe("43 7 * * *");
	});

	it("finds the scheduled workflows, bar the audit's own", () => {
		const found = auditWorkflowsList();

		expect(found).toContain("mutation-nightly.yml");
		expect(found).not.toContain("audit-nightly.yml");
	});

	it("flags a run that failed, is stale or is missing", () => {
		const now = Date.parse("2026-12-20T00:00:00Z");
		const run = (conclusion: string, createdAt: string) => ({
			conclusion,
			created_at: createdAt,
			html_url: "https://example.test/run",
		});
		const problem = (r: ReturnType<typeof run> | undefined) =>
			auditWorkflowProblem({ file: "w.yml", maxAge: 36 * hour, now, run: r });

		expect(problem(run("success", "2026-12-19T12:00:00Z"))).toBeUndefined();
		expect(problem(run("failure", "2026-12-19T12:00:00Z"))).toContain(
			"failure",
		);
		expect(problem(run("success", "2026-12-17T12:00:00Z"))).toContain(
			"past its schedule",
		);
		expect(problem(undefined)).toContain("no completed scheduled run");
	});
});
