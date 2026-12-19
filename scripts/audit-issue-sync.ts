// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Keeps one open issue labelled `nightly-audit` while any audit fails, and closes it when all pass.
import { ghIssueKeep } from "./gh-issue-keep.ts";

export const auditIssueSync = ({
	body,
	failed,
	repository,
}: {
	body: string;
	failed: boolean;
	repository: string;
}): void =>
	ghIssueKeep({
		body,
		color: "d93f0b",
		description: "A nightly audit found drift; fix it at the root",
		label: "nightly-audit",
		open: failed,
		repository,
		title: "Nightly audit failed",
	});
