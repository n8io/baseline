import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const release = readFileSync(
	join(root, ".github/workflows/release.yml"),
	"utf8",
);

// A GITHUB_TOKEN push starts no pull_request run, so the main ruleset would see no
// required checks on the Version packages PR. The release App's token starts one.
describe("release.yml", () => {
	it("opens the Version packages PR with the release App's token", () => {
		expect(release).toMatch(
			/- id: app-token\n {8}uses: actions\/create-github-app-token@[0-9a-f]{40} # v\S+\n/,
		);
		expect(release).toContain(`client-id: \${{ vars.RELEASE_APP_CLIENT_ID }}`);
		expect(release).toContain(
			`private-key: \${{ secrets.RELEASE_APP_PRIVATE_KEY }}`,
		);
		expect(release).toMatch(
			/uses: changesets\/action@[0-9a-f]{40} # v\S+\n {8}with:\n(?: {10}.*\n)*? {10}github-token: \$\{\{ steps\.app-token\.outputs\.token \}\}\n/,
		);
	});

	it("scopes the token to this repository and the App's two permissions", () => {
		const step = release.match(/- id: app-token\n(?: {8}.*\n)*/)?.[0] ?? "";
		expect(step).not.toMatch(/\b(owner|repositories):/);
		expect(step.match(/permission-[a-z-]+: \w+/g)).toEqual([
			"permission-contents: write",
			"permission-pull-requests: write",
		]);
	});

	it("hands changesets/action the token only through its input", () => {
		const step = release.match(/- id: changesets\n(?: {8}.*\n)*/)?.[0] ?? "";
		expect(step).toContain("github-token:");
		expect(step).not.toContain("GITHUB_TOKEN:");
	});

	it("starts no CI run by dispatch and grants nothing workflow-wide", () => {
		expect(release).not.toContain("gh workflow run");
		expect(release).toMatch(/\npermissions: \{\}\n\njobs:/);
		expect(release).not.toMatch(/\bactions:/);
	});

	it("holds id-token only in the job that publishes, after installs without scripts", () => {
		const [version = "", publish = ""] = release.split("\n  publish:\n");

		expect(version).not.toContain("id-token: write");
		expect(publish.match(/id-token: write/g)).toHaveLength(1);
		expect(release.match(/persist-credentials: false/g)).toHaveLength(2);
		expect(release.match(/pnpm install .*/g)).toEqual([
			"pnpm install --frozen-lockfile --ignore-scripts",
			"pnpm install --frozen-lockfile --ignore-scripts",
		]);
	});

	it("hands the v<major> push an explicit URL and the App token as a masked auth header, never in the URL", () => {
		const step = release.slice(
			release.lastIndexOf("- id: git-auth"),
			release.indexOf("\n  site:\n"),
		);
		expect(step).toContain("::add-mask::");
		expect(step).toContain(
			// biome-ignore lint/plugin: this is the workflow's YAML text, with its `${{ }}` expressions, not a URL the test builds.
			`PUSH_URL: https://github.com/\${{ github.repository }}.git`,
		);
		expect(step).toContain(
			"GIT_CONFIG_KEY_0: http.https://github.com/.extraheader",
		);
		expect(step).toContain(
			`GIT_CONFIG_VALUE_0: \${{ steps.git-auth.outputs.header }}`,
		);
		expect(release).not.toMatch(/x-access-token:\$\{\{/);
		expect(release).not.toContain("git push");
	});

	// changesets/action pushes app@<version> right after publish-script exits, and a Project's CI on
	// app-ci.yml@v<major> can start the moment that tag is there. So v<major> is moved by the script,
	// last, and the workflow has no later step for it.
	it("moves v<major> inside the publish script, before the release tags are pushed", () => {
		const scripts: { scripts: Record<string, string> } = JSON.parse(
			readFileSync(join(root, "package.json"), "utf8"),
		);
		const steps = (scripts.scripts["release:publish"] ?? "").split(" && ");

		expect(release).toContain("publish-script: pnpm release:publish");
		expect(steps[0]).toBe("changeset publish");
		expect(steps[1]).toContain("scripts/release-npm-wait.ts");
		expect(steps[2]).toContain("scripts/release-major-tag.ts");
		expect(steps).toHaveLength(3);

		const changesets = release.lastIndexOf("- id: changesets");
		expect(
			release.slice(changesets, release.indexOf("\n  site:\n")),
		).not.toMatch(/\n {6}- /);

		const contextRelease = readFileSync(join(root, "CONTEXT.md"), "utf8").match(
			/^\*\*Release\*\*:\n(.*)$/m,
		)?.[1];
		const releaseDoc = readFileSync(
			join(root, "docs/agents/release.md"),
			"utf8",
		).match(/^7\. \*\*`v<major>` moves\.\*\* (.*)$/m)?.[1];

		expect(contextRelease).toContain("the same `release.yml` run");
		expect(contextRelease).not.toContain("next push");
		expect(releaseDoc).toContain("The same `release.yml` run");
		expect(releaseDoc).toContain(
			"before the run pushes the `app@<version>` tag",
		);
	});
});
