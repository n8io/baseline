import type { FeatureFlagsServerFliptClient } from "./feature-flags-server-flipt-source.ts";

/** A Flipt client over raw values by flag key, as Flipt's engine answers: booleans are boolean flags, the rest variants. */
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

const variantOf = (
	value: unknown,
): { variantAttachment: string; variantKey: string } =>
	typeof value === "string"
		? { variantAttachment: "", variantKey: value }
		: { variantAttachment: JSON.stringify(value), variantKey: "variant" };

/**
 * An in-memory stand-in for Flipt's Node client, with the engine's behaviour: a missing flag and
 * a flag of the other type throw, and a variant in `disabled` does not match.
 */
export const featureFlagsServerTestFliptCreate = ({
	disabled = [],
	values,
}: {
	disabled?: readonly string[];
	values: Readonly<Record<string, unknown>>;
}): FeatureFlagsServerTestFliptClient => {
	const requests: FeatureFlagsServerTestFliptClient["requests"][number][] = [];
	let closes = 0;
	const flagOf = (flagKey: string): unknown => {
		if (!Object.hasOwn(values, flagKey)) {
			throw new Error(`flag "default/${flagKey}" not found`);
		}
		return values[flagKey];
	};
	return {
		close: () => {
			closes += 1;
		},
		closes: () => closes,
		evaluateBoolean: (request) => {
			requests.push(request);
			const value = flagOf(request.flagKey);
			if (typeof value !== "boolean") {
				throw new Error("flag type mismatch: not a boolean flag");
			}
			return { enabled: value, reason: "MATCH_EVALUATION_REASON" };
		},
		evaluateVariant: (request) => {
			requests.push(request);
			const value = flagOf(request.flagKey);
			if (typeof value === "boolean") {
				throw new Error("flag type mismatch: not a variant flag");
			}
			return disabled.includes(request.flagKey)
				? {
						match: false,
						reason: "FLAG_DISABLED_EVALUATION_REASON",
						variantAttachment: "",
						variantKey: "",
					}
				: {
						match: true,
						reason: "MATCH_EVALUATION_REASON",
						...variantOf(value),
					};
		},
		requests,
	};
};
