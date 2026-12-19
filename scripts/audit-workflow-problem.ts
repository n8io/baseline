// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The sentence for a scheduled workflow whose latest run failed, is too old or is missing; undefined when it is fine.
export type AuditWorkflowRun = {
	conclusion: string | null;
	created_at: string;
	html_url: string;
};

export const auditWorkflowProblem = ({
	file,
	maxAge,
	now,
	run,
}: {
	file: string;
	maxAge: number;
	now: number;
	run: AuditWorkflowRun | undefined;
}): string | undefined => {
	if (run === undefined)
		return `${file} has no completed scheduled run on main`;
	if (run.conclusion !== "success") {
		return `${file} last scheduled run ${run.conclusion ?? "ended oddly"}: ${run.html_url}`;
	}
	return now - Date.parse(run.created_at) > maxAge
		? `${file} last ran ${run.created_at}, past its schedule: ${run.html_url}`
		: undefined;
};
