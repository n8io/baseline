// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Fails when a scheduled workflow's latest completed run on main is not a success or is older than its schedule
// allows: a nightly that quietly stopped (a disabled schedule, an expired token) is as bad as one that fails.
// Needs GH_TOKEN. Usage: node scripts/audit-workflows-check.ts <owner/name>
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { auditWorkflowCronRead } from "./audit-workflow-cron-read.ts";
import { auditWorkflowMaxAge } from "./audit-workflow-max-age.ts";
import {
	type AuditWorkflowRun,
	auditWorkflowProblem,
} from "./audit-workflow-problem.ts";
import { auditWorkflowsList } from "./audit-workflows-list.ts";

const workflows = join(
	fileURLToPath(new URL("..", import.meta.url)),
	".github",
	"workflows",
);

const runLatest = (
	repository: string,
	file: string,
): AuditWorkflowRun | undefined => {
	const response: { workflow_runs: AuditWorkflowRun[] } = JSON.parse(
		execFileSync(
			"gh",
			[
				"api",
				"--method",
				"GET",
				`repos/${repository}/actions/workflows/${file}/runs`,
				"-f",
				"branch=main",
				"-f",
				"event=schedule",
				"-f",
				"status=completed",
				"-f",
				"per_page=1",
			],
			{ encoding: "utf8" },
		),
	);
	return response.workflow_runs[0];
};

if (import.meta.main) {
	const [repository = ""] = process.argv.slice(2);
	const now = Date.now();
	const files = auditWorkflowsList();
	if (files.length === 0)
		throw new Error("found no scheduled workflows to check");
	const problems = files
		.map((file) =>
			auditWorkflowProblem({
				file,
				maxAge: auditWorkflowMaxAge(
					auditWorkflowCronRead(readFileSync(join(workflows, file), "utf8")),
				),
				now,
				run: runLatest(repository, file),
			}),
		)
		.filter((problem) => problem !== undefined);
	for (const problem of problems) console.log(`fail: ${problem}`);
	console.log(`${problems.length} scheduled workflows off`);
	process.exitCode = problems.length > 0 ? 1 : 0;
}
