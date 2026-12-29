import { describe, expect, it } from "vitest";
import { workflowBlockRead, workflowRead } from "./workflow-read.ts";

describe("app-ci.yml test budgets", () => {
	const workflow = workflowRead("app-ci.yml");

	it.each([
		{ backstop: 4, command: "pnpm test ", job: "unit", minutes: 2 },
		{
			backstop: 6,
			command: "pnpm test:integration ",
			job: "integration",
			minutes: 4,
		},
	])(
		"holds $command to $minutes minutes, or to the $job-minutes a Project sets",
		({ backstop, command, job, minutes }) => {
			const input = `${job}-minutes`;
			const variable = `${job.toUpperCase()}_MINUTES`;
			const declared = workflowBlockRead(workflow, input);
			const steps = workflowBlockRead(workflow, job);

			expect(declared).toMatch(new RegExp(`default: ${minutes}$`, "m"));
			expect(declared).toMatch(/type: number$/m);
			expect(steps).toContain(`${variable}: \${{ inputs.${input} }}`);
			expect(steps).toContain(`timeout "\${${variable}}m" ${command}`);
			// The job limit would stop a longer budget first, so it grows with it.
			expect(steps).toContain(
				`timeout-minutes: \${{ inputs.${input} > ${minutes} && 30 || ${backstop} }}`,
			);
		},
	);
});
