import { describe, expect, it } from "vitest";
import { workflowRead } from "./workflow-read.ts";

describe("app-ci.yml test budgets", () => {
	const workflow = workflowRead("app-ci.yml");
	const jobOf = (name: string) => {
		const job = workflow.slice(workflow.indexOf(`\n  ${name}:\n`) + 1);
		const next = job.slice(1).search(/\n {2}[a-z-]+:\n/);
		return next === -1 ? job : job.slice(0, next + 1);
	};

	it.each([
		{
			backstop: 4,
			command: "pnpm test ",
			input: "unit-minutes",
			job: "unit",
			minutes: 2,
			variable: "UNIT_MINUTES",
		},
		{
			backstop: 6,
			command: "pnpm test:integration ",
			input: "integration-minutes",
			job: "integration",
			minutes: 4,
			variable: "INTEGRATION_MINUTES",
		},
	])(
		"holds $command to $minutes minutes, or to the $input a Project sets",
		({ backstop, command, input, job, minutes, variable }) => {
			const declared = new RegExp(`\\n {6}${input}:\\n(?: {8}.*\\n)+`).exec(
				workflow,
			)?.[0];
			const steps = jobOf(job);

			expect(declared).toContain(`default: ${minutes}\n`);
			expect(declared).toContain("type: number\n");
			expect(steps).toContain(`${variable}: \${{ inputs.${input} }}`);
			expect(steps).toContain(`timeout "\${${variable}}m" ${command}`);
			// The job limit would stop a longer budget first, so it grows with it.
			expect(steps).toContain(
				`timeout-minutes: \${{ inputs.${input} > ${minutes} && 30 || ${backstop} }}`,
			);
		},
	);
});
