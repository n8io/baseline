import {
	type FeatureFlagsFliptTestFlag,
	featureFlagsFliptTestEvaluatorCreate,
	featureFlagsFliptTestEvaluatorFlagOf,
} from "@n8io/baseline-feature-flags/test-contracts";
import type { FeatureFlagsServerFliptClient } from "./feature-flags-server-flipt-source.ts";

/** A Flipt client over raw values by flag key, answering as Flipt's engine does. */
export type FeatureFlagsServerTestFliptClient =
	FeatureFlagsServerFliptClient & {
		/** Every request the client was asked, in order. */
		readonly requests: readonly {
			readonly context: Record<string, string>;
			readonly entityId: string;
			readonly flagKey: string;
		}[];
		readonly closes: () => number;
	};

/**
 * An in-memory stand-in for Flipt's Node client. `values` are raw values by flag key (see
 * `featureFlagsFliptTestEvaluatorFlagOf`); `flags` are flags as Flipt holds them, for a case a
 * raw value cannot say (a disabled flag, a matched rule, an attachment object).
 */
export const featureFlagsServerTestFliptCreate = ({
	flags = {},
	values = {},
}: {
	flags?: Readonly<Record<string, FeatureFlagsFliptTestFlag>>;
	values?: Readonly<Record<string, unknown>>;
}): FeatureFlagsServerTestFliptClient => {
	const requests: FeatureFlagsServerTestFliptClient["requests"][number][] = [];
	let closes = 0;
	const evaluator = featureFlagsFliptTestEvaluatorCreate({
		flagOf: (flagKey) =>
			Object.hasOwn(flags, flagKey)
				? flags[flagKey]
				: Object.hasOwn(values, flagKey)
					? featureFlagsFliptTestEvaluatorFlagOf(values[flagKey])
					: undefined,
	});
	return {
		close: () => {
			closes += 1;
		},
		closes: () => closes,
		evaluateBoolean: (request) => {
			requests.push(request);
			return evaluator.evaluateBoolean(request);
		},
		evaluateVariant: (request) => {
			requests.push(request);
			return evaluator.evaluateVariant(request);
		},
		requests,
	};
};
