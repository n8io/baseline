import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./repo-root.ts";
import { workflowRead } from "./workflow-read.ts";

// GitHub Actions cannot share a `services:` block or a job container across files, and app-ci.yml
// (called by Projects) cannot call back into ci.yml or a sibling file by a relative path. ci.yml calls
// integration.yml and sast.yml, which hold the template-as-is jobs once; app-ci.yml keeps its own
// copies of the same blocks, and these tests fail when those copies drift.

const read = workflowRead;

// The lines from `<key>:` to the next line indented the same or less, minus comment lines.
const blockRead = (workflow: string, key: string): string => {
	const lines = workflow.split("\n");
	const start = lines.findIndex((line) => line.trim() === `${key}:`);
	expect(start, `${key}: in the workflow`).toBeGreaterThanOrEqual(0);
	const indent = (lines[start] ?? "").search(/\S/);
	const end = lines.findIndex(
		(line, index) =>
			index > start && line.trim() !== "" && line.search(/\S/) <= indent,
	);

	return lines
		.slice(start, end === -1 ? undefined : end)
		.filter((line) => !line.trim().startsWith("#"))
		.join("\n");
};

const semgrepImageRead = (workflow: string) =>
	/^\s*container: (semgrep\/semgrep:\S+@sha256:[0-9a-f]{64})$/m.exec(
		workflow,
	)?.[1];

describe("blocks that ci.yml's reusable workflows and app-ci.yml both carry", () => {
	it("ci.yml runs the template-as-is jobs through the reusable workflows, not inline", () => {
		const ci = read("ci.yml");
		expect(ci).toMatch(
			/\n {2}integration:\n(?: {4}.*\n)*? {4}uses: \.\/\.github\/workflows\/integration\.yml\n/,
		);
		expect(ci).toMatch(
			/\n {2}sast:\n(?: {4}.*\n)*? {4}uses: \.\/\.github\/workflows\/sast\.yml\n/,
		);
		expect(ci).not.toMatch(/^\s*services:$/m);
		expect(semgrepImageRead(ci)).toBeUndefined();
	});

	it("the integration jobs use the same Postgres and Redis services", () => {
		expect(blockRead(read("integration.yml"), "services")).toBe(
			blockRead(read("app-ci.yml"), "services"),
		);
	});

	it("the sast jobs run the same Semgrep image, digest included", () => {
		expect(semgrepImageRead(read("sast.yml"))).toBeDefined();
		expect(semgrepImageRead(read("sast.yml"))).toBe(
			semgrepImageRead(read("app-ci.yml")),
		);
	});

	it("compose.yaml pins the same Postgres and Redis images as the integration jobs", () => {
		const imagesOf = (text: string) =>
			[
				...text.matchAll(
					/image:\s*(?:\$\{IMAGE_REGISTRY:-\})?((?:postgres|redis):\S+)/g,
				),
			]
				.map((m) => m[1])
				.sort();
		const compose = readFileSync(
			join(repoRoot, "apps/app/compose.yaml"),
			"utf8",
		);
		expect(imagesOf(compose)).toHaveLength(2);
		expect(imagesOf(compose)).toEqual(imagesOf(read("integration.yml")));
		expect(imagesOf(compose)).toEqual(imagesOf(read("app-ci.yml")));
	});

	it("the browser jobs run on the host and install Chromium with its deps through one script", () => {
		for (const workflow of [read("ci.yml"), read("app-ci.yml")]) {
			expect(workflow).not.toContain("mcr.microsoft.com/playwright");
		}
		expect(read("ci.yml")).toContain("pnpm test:e2e:install");
		expect(read("app-ci.yml")).toContain("pnpm test:e2e:install");
		expect(
			JSON.parse(readFileSync(join(repoRoot, "apps/app/package.json"), "utf8"))
				.scripts["test:e2e:install"],
		).toBe("playwright install --with-deps chromium");
	});
});
