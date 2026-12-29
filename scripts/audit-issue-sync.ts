// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Keeps one open issue labelled `nightly-audit` while any audit fails, and closes it when all pass.
// Needs GH_TOKEN with issues: write.
import { execFileSync } from "node:child_process";

const label = "nightly-audit";

const ghRun = (args: string[]): string =>
	execFileSync("gh", args, { encoding: "utf8" });

const errorStderr = (error: unknown): unknown =>
	typeof error === "object" && error !== null && "stderr" in error
		? error.stderr
		: "";

const labelEnsure = (repository: string): void => {
	try {
		ghRun([
			"api",
			"--method",
			"POST",
			`repos/${repository}/labels`,
			"-f",
			`name=${label}`,
			"-f",
			"color=d93f0b",
			"-f",
			"description=A nightly audit found drift; fix it at the root",
		]);
	} catch (error) {
		// 422: the label exists already.
		if (!String(errorStderr(error)).includes("422")) throw error;
	}
};

export const auditIssueSync = ({
	body,
	failed,
	repository,
}: {
	body: string;
	failed: boolean;
	repository: string;
}): void => {
	labelEnsure(repository);
	const issues = `repos/${repository}/issues`;
	const found: { number: number; pull_request?: unknown }[] = JSON.parse(
		ghRun([
			"api",
			"--method",
			"GET",
			issues,
			"-f",
			`labels=${label}`,
			"-f",
			"state=open",
			"-f",
			"per_page=100",
		]),
	);
	const issue = found.find((item) => item.pull_request === undefined);
	if (issue === undefined) {
		if (failed)
			ghRun([
				"api",
				"--method",
				"POST",
				issues,
				"-f",
				"title=Nightly audit failed",
				"-f",
				`body=${body}`,
				"-f",
				`labels[]=${label}`,
			]);
	} else if (failed) {
		ghRun([
			"api",
			"--method",
			"PATCH",
			`${issues}/${issue.number}`,
			"-f",
			`body=${body}`,
		]);
	} else {
		ghRun([
			"api",
			"--method",
			"PATCH",
			`${issues}/${issue.number}`,
			"-f",
			"state=closed",
			"-f",
			"state_reason=completed",
		]);
	}
};
