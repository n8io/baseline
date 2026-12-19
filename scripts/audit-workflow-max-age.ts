// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// How long a schedule may go without a run: a day and a half for a daily cron, eight days for a weekly one, 32 for a
// monthly one.
const hour = 60 * 60 * 1000;

export const auditWorkflowMaxAge = (cron: string): number => {
	const [, , dayOfMonth = "*", , dayOfWeek = "*"] = cron.trim().split(/\s+/);
	if (dayOfMonth !== "*") return 32 * 24 * hour;
	return dayOfWeek === "*" ? 36 * hour : 8 * 24 * hour;
};
