// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The nightly quality job: writes the counts and hotspots to the job summary and keeps one open issue labelled
// `tech-debt` up to date with them, so an agent can pick cleanup work from a backlog.
// Needs GH_TOKEN. Usage: node scripts/quality-nightly.ts <owner/name> [job summary file]
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ghIssueKeep } from "./gh-issue-keep.ts";
import { qualityMeasure } from "./quality-measure.ts";
import { qualityReportWrite } from "./quality-report-write.ts";

const [repository = "", summaryPath = ""] = process.argv.slice(2);
const root = fileURLToPath(new URL("..", import.meta.url));
const body = qualityReportWrite(await qualityMeasure(root));

if (summaryPath !== "") appendFileSync(summaryPath, body);

ghIssueKeep({
	body,
	color: "fbca04",
	description:
		"Cleanup work an agent can pick up: type casts, complexity, duplication",
	label: "tech-debt",
	open: true,
	repository,
	title: "Tech debt: type casts, complexity, duplication",
});
