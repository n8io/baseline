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
});
