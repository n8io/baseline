import type { FeatureFlagContextResolved } from "./feature-flags-context.ts";

/**
 * The entity id for a context that has no entry of the entity kind (or one with an empty id).
 * Flipt's client throws on an empty entity id, so a flag with no targeting would not evaluate at
 * all. Every such context shares this one id: a percentage rollout puts them all in one bucket.
 */
export const featureFlagsFliptContextEntityIdAnonymous = "anonymous";

/** What Flipt evaluates a flag for: one entity id, and a flat map of strings for its rules. */
export type FeatureFlagsFliptContextResolved = {
	readonly attributes: Readonly<Record<string, string>>;
	readonly entityId: string;
};

/**
 * Turns a context into what Flipt takes. Flipt has one entity per evaluation, so the id of the
 * `entityKind` entry (default `actor`) is the entity id: it is what a percentage rollout buckets
 * by. A context without that kind has the entity id `featureFlagsFliptContextEntityIdAnonymous`
 * (`"anonymous"`), so a flag without targeting still evaluates. Every kind, that one too, flattens
 * to strings keyed `<kind>.id` and `<kind>.<attribute>`, which is what a Flipt constraint names
 * (`actor.plan`); a number or boolean becomes its text.
 */
export const featureFlagsFliptContext = ({
	context,
	entityKind,
}: {
	context: FeatureFlagContextResolved;
	entityKind: string;
}): FeatureFlagsFliptContextResolved => {
	const id = context[entityKind]?.id ?? "";
	return {
		attributes: Object.fromEntries(
			Object.entries(context).flatMap(([kind, { attributes, id }]) => [
				[`${kind}.id`, id],
				...Object.entries(attributes ?? {}).map(
					([name, value]) => [`${kind}.${name}`, String(value)] as const,
				),
			]),
		),
		entityId: id === "" ? featureFlagsFliptContextEntityIdAnonymous : id,
	};
};
