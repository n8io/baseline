// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The nightly quality job: writes the counts and hotspots to the job summary and keeps one open issue labelled
// `tech-debt` up to date with them, so an agent can pick cleanup work from a backlog.
// Needs GH_TOKEN. Usage: node scripts/quality-nightly.ts <owner/name> [job summary file]
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { qualityMeasure } from "./quality-measure.ts";
import { qualityReportWrite } from "./quality-report-write.ts";

const label = "tech-debt";
const title = "Tech debt: type casts, complexity, duplication";

const gh = (args: string[]): string =>
	execFileSync("gh", args, { encoding: "utf8" });

// What the failed command wrote to stderr; empty when the error carries none.
const errorStderr = (error: unknown): unknown =>
	typeof error === "object" && error !== null && "stderr" in error
		? error.stderr
		: "";

const [repository = "", summaryPath = ""] = process.argv.slice(2);
const root = fileURLToPath(new URL("..", import.meta.url));
const body = qualityReportWrite(await qualityMeasure(root));

if (summaryPath !== "") appendFileSync(summaryPath, body);

// The label may exist already: a 422 then is fine.
try {
	gh([
		"api",
		"--method",
		"POST",
		`repos/${repository}/labels`,
		"-f",
		`name=${label}`,
		"-f",
		"color=fbca04",
		"-f",
		"description=Cleanup work an agent can pick up: type casts, complexity, duplication",
	]);
} catch (error) {
	// 422: the label exists already.
	if (!String(errorStderr(error)).includes("422")) throw error;
}

const open: { number: number; pull_request?: unknown }[] = JSON.parse(
	gh([
		"api",
		"--method",
		"GET",
		`repos/${repository}/issues`,
		"-f",
		`labels=${label}`,
		"-f",
		"state=open",
		"-f",
		"per_page=100",
	]),
);
const issue = open.find((item) => item.pull_request === undefined);
if (issue === undefined) {
	gh([
		"api",
		"--method",
		"POST",
		`repos/${repository}/issues`,
		"-f",
		`title=${title}`,
		"-f",
		`body=${body}`,
		"-f",
		`labels[]=${label}`,
	]);
} else {
	gh([
		"api",
		"--method",
		"PATCH",
		`repos/${repository}/issues/${issue.number}`,
		"-f",
		`body=${body}`,
	]);
}
