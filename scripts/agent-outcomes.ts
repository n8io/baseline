// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Reports what merged pull requests say about the agent harness: per week, and 2 weeks before and
// after each change to it. These numbers, not self-reported speedups, are the evidence for harness changes.
// Usage: pnpm agent-outcomes [--repo owner/name] [--weeks 8] [--append <file>]
// Needs GITHUB_TOKEN, or `gh auth token` to work. Prints markdown to stdout.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { argsParse, argsUsageFail } from "../apps/app/scripts/args.ts";
import { agentOutcomesFetch } from "./agent-outcomes-fetch.ts";
import {
	agentOutcomesReportAppend,
	agentOutcomesReportHarness,
	agentOutcomesReportWeekLatest,
	agentOutcomesReportWeekRow,
	agentOutcomesReportWeekStart,
	agentOutcomesReportWeeks,
} from "./agent-outcomes-report.ts";

const dayMs = 24 * 3_600_000;
const weekMs = 7 * dayMs;
const usage = `Usage: pnpm agent-outcomes [--repo owner/name] [--weeks 8] [--append <file>]`;

if (import.meta.main) {
	const args = argsParse({
		options: {
			append: { type: "string" },
			repo: { default: "n8io/baseline", type: "string" },
			weeks: { default: "8", type: "string" },
		},
		usage,
	});
	if (args !== undefined) {
		const weeks = Number(args.values.weeks);
		if (!Number.isInteger(weeks) || weeks < 1) {
			argsUsageFail(usage);
		} else {
			const now = Date.now();
			// biome-ignore lint/suspicious/noUndeclaredEnvVars: a script run by hand, outside any Turborepo task.
			const fromEnv = process.env["GITHUB_TOKEN"];
			const token =
				fromEnv ??
				execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();
			const shown = agentOutcomesReportWeekStart(now) - (weeks - 1) * weekMs;
			// Two weeks more before the window feed the before side of the harness comparison; the weekly
			// table only shows the weeks from `shown`.
			const { changes, prs: fetched } = await agentOutcomesFetch({
				repo: args.values.repo,
				since: new Date(shown - 2 * weekMs).toISOString(),
				token,
				until: new Date(now).toISOString(),
			});
			const inWindow = fetched.filter((pr) => Date.parse(pr.mergedAt) >= shown);
			console.log(
				[
					"## Weekly outcomes",
					"",
					agentOutcomesReportWeeks({ all: fetched, now, prs: inWindow }),
					"",
					"## Harness changes: 2 weeks before → after",
					"",
					agentOutcomesReportHarness({
						all: fetched,
						changes: changes.filter((c) => Date.parse(c.date) >= shown),
						now,
						prs: fetched,
					}),
				].join("\n"),
			);
			if (args.values.append !== undefined) {
				const weekStart = agentOutcomesReportWeekLatest(now);
				const row = agentOutcomesReportWeekRow({
					all: fetched,
					prs: fetched,
					weekStart,
				});
				const label = new Date(weekStart).toISOString().slice(0, 10);
				const text = readFileSync(args.values.append, "utf8");
				writeFileSync(
					args.values.append,
					agentOutcomesReportAppend({ fileText: text, label, row }),
				);
			}
		}
	}
}
