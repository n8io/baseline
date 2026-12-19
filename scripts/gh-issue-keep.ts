// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Keeps one open issue per label: creates it, updates its body, or (when `open` is false) closes it.
// Needs GH_TOKEN with issues: write.
import { ghRun } from "./gh-run.ts";

const errorStderr = (error: unknown): unknown =>
	typeof error === "object" && error !== null && "stderr" in error
		? error.stderr
		: "";

const labelEnsure = ({
	color,
	description,
	label,
	repository,
}: {
	color: string;
	description: string;
	label: string;
	repository: string;
}): void => {
	try {
		ghRun([
			"api",
			"--method",
			"POST",
			`repos/${repository}/labels`,
			"-f",
			`name=${label}`,
			"-f",
			`color=${color}`,
			"-f",
			`description=${description}`,
		]);
	} catch (error) {
		// 422: the label exists already.
		if (!String(errorStderr(error)).includes("422")) throw error;
	}
};

export const ghIssueKeep = ({
	body,
	color,
	description,
	label,
	open,
	repository,
	title,
}: {
	body: string;
	color: string;
	description: string;
	label: string;
	open: boolean;
	repository: string;
	title: string;
}): void => {
	labelEnsure({ color, description, label, repository });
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
		if (open)
			ghRun([
				"api",
				"--method",
				"POST",
				issues,
				"-f",
				`title=${title}`,
				"-f",
				`body=${body}`,
				"-f",
				`labels[]=${label}`,
			]);
	} else if (open) {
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
