import type { FeatureFlagContextResolved } from "@n8io/baseline-feature-flags/adapter";
import { featureFlagsFliptContextEntityIdAnonymous } from "@n8io/baseline-feature-flags/adapter-flipt";
import {
	featureFlagsFliptTestEvaluatorCreate,
	featureFlagsFliptTestEvaluatorFlagOf,
} from "@n8io/baseline-feature-flags/test-contracts";
import type { FeatureFlagsBrowserFliptClient } from "./feature-flags-browser-flipt-source.ts";

/** Raw values by flag key for the entity a request names, as Flipt would hold them. */
type Values = (
	context: FeatureFlagContextResolved,
) => Readonly<Record<string, unknown>>;

/** A stand-in for Flipt's browser client that tests can push changes through. */
export type FeatureFlagsBrowserTestFliptClient =
	FeatureFlagsBrowserFliptClient & {
		readonly closes: () => number;
		/** Every request the client was asked, in order. */
		readonly requests: readonly {
			readonly context: Record<string, string>;
			readonly entityId: string;
			readonly flagKey: string;
		}[];
		/** Changes what Flipt serves and tells the listeners, as a stream message would. */
		valuesSet(values: Values): void;
	};

/**
 * An in-memory stand-in for Flipt's browser client, answering as Flipt's engine does (see
 * `featureFlagsFliptTestEvaluatorCreate`). The entity id of a request is its context's `actor`;
 * the anonymous entity id is a context with none.
 */
export const featureFlagsBrowserTestFliptCreate = ({
	values,
}: {
	values: Values;
}): FeatureFlagsBrowserTestFliptClient => {
	let current = values;
	let closes = 0;
	const listeners = new Set<() => void>();
	const requests: FeatureFlagsBrowserTestFliptClient["requests"][number][] = [];
	const evaluatorOf = (entityId: string) =>
		featureFlagsFliptTestEvaluatorCreate({
			flagOf: (flagKey) => {
				const all = current(
					entityId === featureFlagsFliptContextEntityIdAnonymous
						? {}
						: { actor: { id: entityId } },
				);
				return Object.hasOwn(all, flagKey)
					? featureFlagsFliptTestEvaluatorFlagOf(all[flagKey])
					: undefined;
			},
		});
	return {
		addStateUpdateListener: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		close: () => {
			closes += 1;
			listeners.clear();
		},
		closes: () => closes,
		evaluateBoolean: (request) => {
			requests.push(request);
			return evaluatorOf(request.entityId).evaluateBoolean(request);
		},
		evaluateVariant: (request) => {
			requests.push(request);
			return evaluatorOf(request.entityId).evaluateVariant(request);
		},
		requests,
		valuesSet: (next) => {
			current = next;
			for (const listener of [...listeners]) {
				listener();
			}
		},
	};
};
