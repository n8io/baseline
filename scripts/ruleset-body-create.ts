// The CI ruleset app-create puts on a new Project's default branch.
import { guardrailCheck } from "./guardrail-check.ts";
import { requiredJobs } from "./required-jobs.ts";

export type Rule = { parameters?: Record<string, unknown>; type: string };
export type Ruleset = {
	bypass_actors: unknown[];
	conditions: { ref_name: { exclude: string[]; include: string[] } };
	enforcement: string;
	name: string;
	rules: Rule[];
	target: string;
};

// The ruleset on the default branch, the rules baseline's own main has: no deletion, no force
// push, a pull request with squash as the only merge method and no required approvals (so a
// Dependabot merge with GITHUB_TOKEN still works), `ci / gate`, the app-ci.yml job that needs every other
// one, and `guardrail-approval / approval`, which holds a change to a guardrail path for the owner's approval. No bypass actors.
export const rulesetBodyCreate = (): Ruleset => ({
	bypass_actors: [],
	conditions: { ref_name: { exclude: [], include: ["~DEFAULT_BRANCH"] } },
	enforcement: "active",
	name: "ci",
	rules: [
		{ type: "deletion" },
		{ type: "non_fast_forward" },
		{
			parameters: {
				allowed_merge_methods: ["squash"],
				dismiss_stale_reviews_on_push: false,
				require_code_owner_review: false,
				require_last_push_approval: false,
				required_approving_review_count: 0,
				required_review_thread_resolution: false,
			},
			type: "pull_request",
		},
		{
			parameters: {
				do_not_enforce_on_create: false,
				required_status_checks: [
					...requiredJobs.map((job) => `ci / ${job}`),
					guardrailCheck,
				].map((context) => ({ context })),
				strict_required_status_checks_policy: false,
			},
			type: "required_status_checks",
		},
	],
	target: "branch",
});
