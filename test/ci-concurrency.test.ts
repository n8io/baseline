import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(join(root, file), "utf8");

// A run on main gets its run id as its group, so a newer run on main never cancels it.
const concurrency = [
	"concurrency:",
	`  group: ci-\${{ github.ref == 'refs/heads/main' && github.run_id || github.ref }}`,
	"  cancel-in-progress: true",
].join("\n");

describe("ci.yml runs", () => {
	it.each([".github/workflows/ci.yml", "apps/app/.github/workflows/ci.yml"])(
		"%s cancels a superseded run on its ref, never one on main",
		(file) => {
			expect(read(file)).toContain(`\n${concurrency}\n`);
		},
	);

	// tests-weakened, pr-tier and pr-evidence read the pull request body when the run starts, so a body edit
	// that adds `## Removed tests` must start a run, or ci / gate stays red until a push.
	it.each([".github/workflows/ci.yml", "apps/app/.github/workflows/ci.yml"])(
		"%s reruns on a pull request edit, so a body fix reaches the body checks",
		(file) => {
			expect(read(file)).toContain(
				"\n  pull_request:\n    types: [opened, synchronize, reopened, edited]\n",
			);
		},
	);

	it("baseline's run on main restores and alone saves the Turborepo cache, and the nightly run forces every task", () => {
		const ci = read(".github/workflows/ci.yml");
		expect(ci).toContain(
			'\n  push:\n    branches: [main]\n  workflow_dispatch:\n  schedule:\n    - cron: "17 7 * * *"\n',
		);
		expect(ci).not.toMatch(/uses: actions\/cache@/);
		expect(ci).not.toContain("github.event_name == 'push'");
		expect(ci).not.toContain("github.event_name != 'push'");
		expect(ci).toMatch(
			/- if: github\.ref == 'refs\/heads\/main'\n {8}uses: actions\/cache\/save@/,
		);
		// One save: the Turborepo cache. The Stryker jobs live in mutation-nightly.yml.
		expect(ci.match(/uses: actions\/cache\/save@/g)).toHaveLength(1);
		// main restores the cache too, and prunes entries older than a week before it saves.
		expect(ci).toMatch(/- uses: actions\/cache\/restore@/);
		expect(ci).toContain("find .turbo/cache -type f -mtime +7 -delete");
		expect(ci).toContain(
			"github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && '--force'",
		);
		expect(ci).toContain(
			"\n  automerge:\n    if: github.event_name == 'pull_request'\n",
		);
	});

	// At Turborepo's default of 10 tasks at once, the root tests compete with every Package's for the runner's
	// CPUs, and redis-services-up.redis.test.ts's beforeAll runs past its 10 s budget on a pull request.
	it("baseline caps Turborepo at 2 tasks at once on every run, not only the nightly one", () => {
		expect(read(".github/workflows/ci.yml")).toContain(
			"- run: pnpm turbo run check test build --concurrency=2 ${{",
		);
	});

	// A GITHUB_TOKEN push starts no workflow, a GITHUB_TOKEN dispatch always does.
	it("baseline starts its run on main after a Dependabot merge, which a push cannot", () => {
		const ci = read(".github/workflows/ci.yml");
		const job = ci.slice(ci.indexOf("\n  main-run:\n"));
		expect(job).toContain(
			"\n    if: github.event.pull_request.user.login == 'dependabot[bot]'\n    needs: automerge\n",
		);
		expect(job).toContain(
			"\n    permissions:\n      actions: write\n      pull-requests: read\n",
		);
		expect(job).toContain(`GH_REPO: \${{ github.repository }}`);
		// A failed lookup fails the job instead of skipping the dispatch.
		expect(job).toContain(
			'merged=$(gh api "repos/$GH_REPO/pulls/$PR_NUMBER" --jq .merged)\n',
		);
		expect(job).toContain(
			'if [ "$merged" = true ]; then gh workflow run ci.yml --ref main; fi\n',
		);
	});

	it("the Template dispatches its deploy after a Dependabot merge, which a push cannot", () => {
		const ci = read("apps/app/.github/workflows/ci.yml");
		const job = ci.slice(ci.indexOf("\n  deploy-after-automerge:\n"));
		expect(job).toContain(
			"\n    if: github.event.pull_request.user.login == 'dependabot[bot]' && vars.DEPLOY_HOST != ''\n    needs: automerge\n",
		);
		expect(job).toContain(
			"\n    permissions:\n      actions: write\n      pull-requests: read\n",
		);
		expect(job).toContain(
			'if [ "$merged" = true ]; then gh workflow run deploy.yml --ref main; fi\n',
		);
	});

	it("dependabot-automerge.yml asks Projects for no new permission", () => {
		const automerge = read(".github/workflows/dependabot-automerge.yml");
		expect(automerge).toContain("\non:\n  workflow_call:\n\n");
		expect(automerge).toContain(
			"\n    permissions:\n      contents: write\n      pull-requests: write\n    steps:",
		);
		expect(automerge).not.toContain("actions:");
	});

	it("the Template's run never starts on push, which a private Project pays for, and runs every test nightly", () => {
		expect(read("apps/app/.github/workflows/ci.yml")).toContain(
			'\non:\n  pull_request:\n    types: [opened, synchronize, reopened, edited]\n  schedule:\n    - cron: "17 7 * * *"\n  workflow_dispatch:\n',
		);
	});

	it("checks out without keeping the token, since no ci job pushes", () => {
		const ci = read(".github/workflows/ci.yml");
		const checkouts = ci.match(/uses: actions\/checkout@.*\n(?: {8}.*\n)*/g);
		expect(checkouts?.length).toBeGreaterThan(0);
		for (const checkout of checkouts ?? [])
			expect(checkout).toContain("persist-credentials: false");
	});

	it("baseline's change filter skips the heavy jobs on a Version packages PR that only moves versions", () => {
		const ci = read(".github/workflows/ci.yml");
		expect(ci).toContain(`HEAD_REF: \${{ github.head_ref }}`);
		expect(ci).toContain(`[ "$HEAD_REF" = changeset-release/main ]`);
		expect(ci).toContain(`grep -q '^apps/app/' <<< "$files"; then code=false`);
	});
});
