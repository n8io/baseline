// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The nightly audit run: executes each audit in scripts/audit-list.ts, writes the results to the job summary and
// keeps one `nightly-audit` issue current. Exits 1 when any audit fails. Every audit runs even after one fails.
// Needs GH_TOKEN. Usage: node scripts/audit-nightly.ts <owner/name> [job summary file]
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { auditIssueSync } from "./audit-issue-sync.ts";
import { type Audit, auditList } from "./audit-list.ts";
import { type AuditResult, auditReportWrite } from "./audit-report-write.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

// Each audit gets the repository as its one argument; the ones that need no repository ignore it.
const auditRun = ({
	audit: { name, script },
	repository,
}: {
	audit: Audit;
	repository: string;
}): AuditResult => {
	const run = spawnSync(process.execPath, [script, repository], {
		cwd: root,
		encoding: "utf8",
		maxBuffer: 16 * 1024 * 1024,
	});
	return { name, ok: run.status === 0, output: `${run.stdout}${run.stderr}` };
};

if (import.meta.main) {
	const [repository = "", summaryPath = ""] = process.argv.slice(2);
	const results = auditList.map((audit) => auditRun({ audit, repository }));
	const body = auditReportWrite(results);
	const failed = results.some(({ ok }) => !ok);
	console.log(body);
	if (summaryPath !== "") appendFileSync(summaryPath, body);
	auditIssueSync({
		body,
		failed,
		repository,
	});
	process.exitCode = failed ? 1 : 0;
}
