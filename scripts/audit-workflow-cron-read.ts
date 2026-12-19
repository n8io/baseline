// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The first cron expression a workflow file schedules.
export const auditWorkflowCronRead = (workflow: string): string =>
	/^\s+- cron:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(workflow)?.[1] ?? "* * * * *";
