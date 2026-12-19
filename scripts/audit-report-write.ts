// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Writes the nightly audit results as the Markdown a job summary and the `nightly-audit` issue both show.
export type AuditResult = { name: string; ok: boolean; output: string };

const outputLines = (output: string): string =>
	output
		.split("\n")
		.filter((line) => line.startsWith("fail:"))
		.slice(0, 50)
		.join("\n");

export const auditReportWrite = (results: readonly AuditResult[]): string => {
	const failed = results.filter(({ ok }) => !ok);
	return [
		failed.length === 0
			? "Every nightly audit passed."
			: `${failed.length} of ${results.length} nightly audits failed. Fix each at its root; none is retried or skipped.`,
		"",
		"| Audit | Result |",
		"| --- | --- |",
		...results.map(({ name, ok }) => `| ${name} | ${ok ? "pass" : "FAIL"} |`),
		...failed.flatMap(({ name, output }) => [
			"",
			`### ${name}`,
			"",
			"```",
			outputLines(output) || output.trim().split("\n").slice(-20).join("\n"),
			"```",
		]),
		"",
	].join("\n");
};
