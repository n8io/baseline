// Copied from packages/feature-flags-server/src/feature-flags-server-flipt-context.ts; keep the two in step.
import type { FeatureFlagContextResolved } from "@n8io/baseline-feature-flags/adapter";

/** What Flipt evaluates a flag for: one entity id, and a flat map of strings for its rules. */
type FliptEvaluationContext = {
	readonly attributes: Readonly<Record<string, string>>;
	readonly entityId: string;
};

/**
 * Turns a context into what Flipt takes. Flipt has one entity per evaluation, so the id of the
 * `entityKind` entry (default `actor`) is the entity id: it is what a percentage rollout buckets
 * by. A context without that kind has the entity id `""`. Every kind, that one too, flattens to
 * strings keyed `<kind>.id` and `<kind>.<attribute>`, which is what a Flipt constraint names
 * (`actor.plan`); a number or boolean becomes its text.
 */
export const featureFlagsBrowserFliptContext = ({
	context,
	entityKind,
}: {
	context: FeatureFlagContextResolved;
	entityKind: string;
}): FliptEvaluationContext => ({
	attributes: Object.fromEntries(
		Object.entries(context).flatMap(([kind, { attributes, id }]) => [
			[`${kind}.id`, id],
			...Object.entries(attributes ?? {}).map(
				([name, value]) => [`${kind}.${name}`, String(value)] as const,
			),
		]),
	),
	entityId: context[entityKind]?.id ?? "",
});
