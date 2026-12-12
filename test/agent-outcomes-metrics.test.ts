import { describe, expect, it } from "vitest";
import {
	type AgentOutcomesPr,
	agentOutcomesMetrics,
	agentOutcomesMetricsPercentile,
} from "../scripts/agent-outcomes-metrics.ts";

const pr = (overrides: Partial<AgentOutcomesPr> = {}): AgentOutcomesPr => ({
	body: "",
	ciRuns: [],
	commitMessage: "",
	createdAt: "2026-01-05T00:00:00Z",
	files: [{ changes: 10, path: "src/a.ts" }],
	headRef: "branch",
	mergedAt: "2026-01-05T10:00:00Z",
	number: 1,
	title: "Add a",
	...overrides,
});

const run = (
	conclusion: string | null,
	createdAt: string,
	attempt = 1,
): AgentOutcomesPr["ciRuns"][number] => ({ attempt, conclusion, createdAt });

const metric = (key: string, prs: AgentOutcomesPr[], all = prs) =>
	agentOutcomesMetrics.find((m) => m.key === key)?.value({ all, prs });

describe("agentOutcomesMetrics", () => {
	it("merged counts the pull requests", () => {
		expect(metric("merged", [pr(), pr({ number: 2 })])).toBe(2);
		expect(metric("merged", [])).toBe(0);
	});

	it("agentShare reads the body and the commit trailers", () => {
		const prs = [
			pr({
				body: "🤖 Generated with [Claude Code](https://claude.com/claude-code)",
			}),
			pr({ commitMessage: "x\n\nCo-Authored-By: Claude Opus <a@b>" }),
			pr({ commitMessage: "x\n\nClaude-Session: https://x" }),
			pr({
				body: "by hand",
				commitMessage: "mentions Co-Authored-By: Claude inline",
			}),
		];
		expect(metric("agentShare", prs)).toBe(0.75);
		expect(metric("agentShare", [])).toBeNull();
	});

	it("ciFirstRunFailure skips a cancelled earliest run and counts a rerun as failed", () => {
		const cancelledThenGreen = pr({
			ciRuns: [
				run("success", "2026-01-05T02:00:00Z"),
				run("cancelled", "2026-01-05T01:00:00Z"),
			],
		});
		const failed = pr({ ciRuns: [run("failure", "2026-01-05T01:00:00Z")] });
		const rerun = pr({ ciRuns: [run("success", "2026-01-05T01:00:00Z", 2)] });
		const noRuns = pr();
		expect(metric("ciFirstRunFailure", [cancelledThenGreen])).toBe(0);
		expect(metric("ciFirstRunFailure", [failed, rerun])).toBe(1);
		expect(
			metric("ciFirstRunFailure", [cancelledThenGreen, failed, noRuns]),
		).toBe(0.5);
		expect(metric("ciFirstRunFailure", [noRuns])).toBeNull();
	});

	it("ciRounds sums the attempts of a pull request's runs, over pull requests with runs", () => {
		const two = pr({
			ciRuns: [
				run("success", "2026-01-05T01:00:00Z", 2),
				run("success", "2026-01-05T03:00:00Z"),
			],
		});
		const one = pr({ ciRuns: [run("success", "2026-01-05T01:00:00Z")] });
		expect(metric("ciRounds", [two, one, pr()])).toBe(2);
		expect(metric("ciRounds", [pr()])).toBeNull();
	});

	it("revertRate matches the number as a whole number, or the title", () => {
		const target = pr({ number: 12, title: "Add widget" });
		const revert = (overrides: Partial<AgentOutcomesPr>) =>
			pr({ mergedAt: "2026-01-06T00:00:00Z", number: 99, ...overrides });
		expect(
			metric("revertRate", [target], [target, revert({ title: "Revert #12" })]),
		).toBe(1);
		expect(
			metric(
				"revertRate",
				[target],
				[
					target,
					revert({ body: "Reverts #12.", title: "⏪ Revert the widget" }),
				],
			),
		).toBe(1);
		expect(
			metric(
				"revertRate",
				[target],
				[target, revert({ title: 'Revert "Add widget"' })],
			),
		).toBe(1);
		expect(
			metric(
				"revertRate",
				[target],
				[target, revert({ title: "Revert #123" })],
			),
		).toBe(0);
		// Merged before the target, not a revert at all, or "revert" not leading the title.
		expect(
			metric(
				"revertRate",
				[target],
				[
					target,
					revert({ mergedAt: "2026-01-04T00:00:00Z", title: "Revert #12" }),
					revert({ title: "Mention #12" }),
					revert({ body: "Follows #12.", title: "Prevent revert loops" }),
				],
			),
		).toBe(0);
		expect(metric("revertRate", [])).toBeNull();
	});

	it("followUpFixRate needs a fix within 7 days sharing a file that is not noise", () => {
		const target = pr({
			files: [
				{ changes: 1, path: "src/a.ts" },
				{ changes: 1, path: "pnpm-lock.yaml" },
			],
		});
		const fix = (overrides: Partial<AgentOutcomesPr>) =>
			pr({
				mergedAt: "2026-01-07T00:00:00Z",
				number: 2,
				title: "Fix a",
				...overrides,
			});
		const hit = fix({ files: [{ changes: 1, path: "src/a.ts" }] });
		const late = fix({
			files: [{ changes: 1, path: "src/a.ts" }],
			mergedAt: "2026-01-13T00:00:00Z",
		});
		const lockOnly = fix({ files: [{ changes: 1, path: "pnpm-lock.yaml" }] });
		const notFix = fix({
			files: [{ changes: 1, path: "src/a.ts" }],
			title: "Refactor a",
		});
		const bug = fix({
			files: [{ changes: 1, path: "src/a.ts" }],
			title: "🐛 a",
		});
		const fixture = fix({
			files: [{ changes: 1, path: "src/a.ts" }],
			title: "Add a fixture for a",
		});
		const sweep = fix({
			files: [
				{ changes: 1, path: "src/a.ts" },
				{ changes: 1, path: "src/x.ts" },
				{ changes: 1, path: "src/y.ts" },
			],
		});
		expect(metric("followUpFixRate", [target], [target, sweep])).toBe(0);
		expect(metric("followUpFixRate", [target], [target, hit])).toBe(1);
		expect(metric("followUpFixRate", [target], [target, bug])).toBe(1);
		expect(metric("followUpFixRate", [target], [target, late])).toBe(0);
		expect(metric("followUpFixRate", [target], [target, lockOnly])).toBe(0);
		expect(metric("followUpFixRate", [target], [target, notFix])).toBe(0);
		expect(metric("followUpFixRate", [target], [target, fixture])).toBe(0);
		expect(metric("followUpFixRate", [])).toBeNull();
	});

	it("leadTimeP50Minutes is the nearest-rank p50 of minutes from open to merge", () => {
		const minutes = (m: number, number: number) =>
			pr({
				mergedAt: new Date(
					Date.parse("2026-01-05T00:00:00Z") + m * 60_000,
				).toISOString(),
				number,
			});
		expect(
			metric("leadTimeP50Minutes", [
				minutes(1, 1),
				minutes(5, 2),
				minutes(100, 3),
			]),
		).toBe(5);
		expect(metric("leadTimeP50Minutes", [])).toBeNull();
	});

	it("sizeP50 and sizeP90 sum changed lines without noise files", () => {
		const sized = (lines: number, number: number) =>
			pr({
				files: [
					{ changes: lines, path: "src/a.ts" },
					{ changes: 5000, path: "pnpm-lock.yaml" },
					{ changes: 5000, path: "apps/app/CHANGELOG.md" },
					{ changes: 5000, path: ".changeset/x.md" },
				],
				number,
			});
		const prs = Array.from({ length: 10 }, (_, i) =>
			sized((i + 1) * 10, i + 1),
		);
		expect(metric("sizeP50", prs)).toBe(50);
		expect(metric("sizeP90", prs)).toBe(90);
		expect(metric("sizeP50", [])).toBeNull();
	});
});

describe("agentOutcomesMetricsPercentile", () => {
	it("takes the nearest rank, and null of nothing", () => {
		expect(agentOutcomesMetricsPercentile([4, 1, 3, 2], 0.5)).toBe(2);
		expect(agentOutcomesMetricsPercentile([4, 1, 3, 2], 0.9)).toBe(4);
		expect(agentOutcomesMetricsPercentile([7], 0.01)).toBe(7);
		expect(agentOutcomesMetricsPercentile([], 0.5)).toBeNull();
	});
});
