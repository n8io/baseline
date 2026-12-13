import type { Ruleset } from "./ruleset-body-create.ts";

// The fields a ruleset is judged by, in a fixed order: GitHub's answer also carries ids, dates
// and defaults the body never sets, and lists rules and checks in no stable order.
// The parameters under the given keys, in key order: GitHub adds defaults the body never sets
// (required_reviewers) and answers in its own key order.
const parametersPick = ({
	keys,
	parameters,
}: {
	keys: string[];
	parameters: Record<string, unknown> | undefined;
}) =>
	Object.fromEntries(keys.toSorted().map((key) => [key, parameters?.[key]]));

// The `context` of each required status check in GitHub's answer; anything else reads as none.
const contextsRead = (value: unknown): string[] =>
	Array.isArray(value)
		? value.flatMap((check) =>
				typeof check === "object" &&
				check !== null &&
				"context" in check &&
				typeof check.context === "string"
					? [check.context]
					: [],
			)
		: [];

const rulesetNormalize = ({
	ruleset,
	shape,
}: {
	ruleset: Partial<Ruleset>;
	shape: Ruleset;
}) => ({
	bypass_actors: ruleset.bypass_actors ?? [],
	conditions: ruleset.conditions,
	enforcement: ruleset.enforcement,
	rules: Object.fromEntries(
		(ruleset.rules ?? [])
			.map(({ parameters, type }): [string, unknown] => [
				type,
				type === "required_status_checks"
					? {
							checks: contextsRead(
								parameters?.["required_status_checks"],
							).sort(),
							create: parameters?.["do_not_enforce_on_create"],
							strict: parameters?.["strict_required_status_checks_policy"],
						}
					: parametersPick({
							keys: Object.keys(
								shape.rules.find((rule) => rule.type === type)?.parameters ??
									{},
							),
							parameters,
						}),
			])
			.sort(([a], [b]) => a.localeCompare(b)),
	),
	target: ruleset.target,
});

// What differs between the ruleset on GitHub and the wanted one, as short phrases; empty when
// they are the same.
export const rulesetChangesFind = ({
	current,
	wanted,
}: {
	current: Partial<Ruleset>;
	wanted: Ruleset;
}): string[] => {
	const have = rulesetNormalize({ ruleset: current, shape: wanted });
	const want = rulesetNormalize({ ruleset: wanted, shape: wanted });
	const changes: string[] = [];
	for (const field of [
		"bypass_actors",
		"conditions",
		"enforcement",
		"target",
	] as const) {
		if (JSON.stringify(have[field]) !== JSON.stringify(want[field]))
			changes.push(`changed ${field}`);
	}
	for (const type of new Set([
		...Object.keys(have.rules),
		...Object.keys(want.rules),
	])) {
		if (!(type in have.rules)) changes.push(`added rule ${type}`);
		else if (!(type in want.rules)) changes.push(`removed rule ${type}`);
		else if (
			JSON.stringify(have.rules[type]) !== JSON.stringify(want.rules[type])
		)
			changes.push(
				`changed rule ${type}${checksChangeDescribe(
					checksOf(have.rules[type]),
					checksOf(want.rules[type]),
				)}`,
			);
	}
	return changes;
};

type Checks = { checks?: string[] };

const checksOf = (rule: unknown): Checks =>
	typeof rule === "object" &&
	rule !== null &&
	"checks" in rule &&
	Array.isArray(rule.checks)
		? { checks: rule.checks.filter((c) => typeof c === "string") }
		: {};

// Which required checks a change adds and removes, so an upgrade can see it only drops checks.
const checksChangeDescribe = (have: Checks, want: Checks): string => {
	const added = (want.checks ?? []).filter((c) => !have.checks?.includes(c));
	const removed = (have.checks ?? []).filter((c) => !want.checks?.includes(c));
	const named = [
		...(added.length > 0 ? [`added ${added.join(", ")}`] : []),
		...(removed.length > 0 ? [`removed ${removed.join(", ")}`] : []),
	];
	return named.length > 0 ? ` (${named.join("; ")})` : "";
};
