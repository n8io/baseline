import { describe, expect, it } from "vitest";
import { workflowRead } from "./workflow-read.ts";

describe("app-ci.yml check job", () => {
	const workflow = workflowRead("app-ci.yml");
	const job = workflow.slice(workflow.indexOf("\n  check:\n"));
	const steps = job
		.slice(0, job.search(/\n {2}(?!check:)[a-z-]+:\n/))
		.split(/\n {6}- /);
	const cacheSteps = steps.filter((step) => step.includes("key: check-tsc-"));

	it("saves tsc's build info after a failed check too, so the next run starts from it", () => {
		const save = cacheSteps.find((step) =>
			step.includes("actions/cache/save@"),
		);

		expect(save).toContain("!cancelled()");
		expect(save).toContain("steps.install.outcome == 'success'");
		// actions/cache saves only when the whole job passes.
		expect(cacheSteps.join("\n")).not.toContain("actions/cache@");
	});

	it("holds pnpm check to 30 s, or to the check-seconds a Project sets", () => {
		const input = /\n {6}check-seconds:\n(?: {8}.*\n)+/.exec(workflow)?.[0];
		const run = steps.find((step) => step.includes("pnpm check"));

		expect(input).toContain("default: 30\n");
		expect(input).toContain("type: number\n");
		expect(run).toMatch(/CHECK_SECONDS: \$\{\{ inputs\.check-seconds \}\}/);
		expect(run).toMatch(/timeout "\$\{CHECK_SECONDS\}s" pnpm check/);
	});
});
