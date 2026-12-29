// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The risk tier of each kind of path, in one table; docs/agents/review.md says what each tier needs before merge.
// The first rule that matches a path decides its tier, so a rule sits above the ones it must win over: a test of a
// guard script is Low, the guard script itself High. A path no rule matches is Medium (Package, Template or script code).
import { testsWeakenedFilePattern } from "../apps/app/scripts/tests-weakened-file-pattern.ts";

export type PrTier = "High" | "Low" | "Medium";

export type PrTierRule = { note: string; pattern: RegExp; tier: PrTier };

export const prTierRules: readonly PrTierRule[] = [
	{
		note: "agent instructions",
		pattern: /(^|\/)(AGENTS|CLAUDE)\.md$/,
		tier: "High",
	},
	{
		note: "agent config",
		pattern: /(^|\/)\.claude\/|^\.devcontainer\//,
		tier: "High",
	},
	{
		note: "CI",
		pattern:
			/^\.github\/(workflows|semgrep)\/|^\.github\/(dependabot|zizmor)\.yml$/,
		tier: "High",
	},
	{ note: "a migration", pattern: /(^|\/)migrations\//, tier: "High" },
	{
		note: "security doc",
		pattern: /^docs\/agents\/security\.md$/,
		tier: "High",
	},
	{
		note: "release config",
		pattern: /^\.changeset\/config\.json$/,
		tier: "High",
	},
	{ note: "a test", pattern: testsWeakenedFilePattern, tier: "Low" },
	{ note: "a test file", pattern: /(^|\/)test\//, tier: "Low" },
	{
		note: "an agent hook",
		pattern: /^(apps\/app\/)?scripts\/agent-hook-/,
		tier: "High",
	},
	{
		note: "a guard script",
		pattern: /^(apps\/app\/)?scripts\/(pr-|tests-weakened-|quality-base-)/,
		tier: "High",
	},
	{
		note: "release machinery",
		pattern: /^(apps\/app\/)?scripts\/[^/]*release[^/]*$/,
		tier: "High",
	},
	{
		note: "authn code",
		pattern: /^packages\/authn[^/]*\/src\/|^apps\/app\/src\/authn/,
		tier: "High",
	},
	{ note: "docs", pattern: /\.md$/, tier: "Low" },
	{
		note: "a lint or architecture sample",
		pattern: /^apps\/app\/(lint-plugin|architecture-test)-samples\/.*\.txt$/,
		tier: "Low",
	},
];
