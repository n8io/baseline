import type { FeatureFlagContextResolved } from "@n8io/baseline-feature-flags/adapter";
import type { EvaluationContext } from "@openfeature/server-sdk";

/**
 * A context in the shape LaunchDarkly's OpenFeature provider reads: one multi-kind context with an
 * entry for each kind. `id` becomes the kind's key; an attribute named `targetingKey` cannot
 * replace it. A context with no kinds is one anonymous user, since LaunchDarkly rejects a
 * multi-kind context that has none.
 */
export const featureFlagsServerLaunchDarklyContext = (
	context: FeatureFlagContextResolved,
): EvaluationContext => {
	const kinds = Object.entries(context);
	if (kinds.length === 0)
		return { anonymous: true, kind: "user", targetingKey: "anonymous" };
	return {
		...Object.fromEntries(
			kinds.map(([kind, { attributes, id }]) => [
				kind,
				{ ...attributes, targetingKey: id },
			]),
		),
		kind: "multi",
	};
};
