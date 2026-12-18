import { describe, expect, it } from "vitest";
import { workflowRead } from "./workflow-read.ts";

describe("app-ci.yml dependency-review", () => {
	// GitHub serves the dependency-review API on a private repository only with paid Code Security, so the
	// action answers 403 there. The job still runs, so the gate sees a result, but its steps are public only.
	it("reviews only a public repository's pull requests", () => {
		const job = workflowRead("app-ci.yml")
			.split("\n  dependency-review:\n")[1]
			?.split("\n\n")[0];
		const steps = (job ?? "")
			.split("\n")
			.filter((line) => line.includes("- if:"));
		expect(steps.length).toBeGreaterThan(0);
		expect(
			steps.every((line) => line.includes("!github.event.repository.private")),
		).toBe(true);
	});
});
