import type {
	FeatureFlagsFliptEvaluator,
	FeatureFlagsFliptRequest,
} from "./feature-flags-flipt-read.ts";

/**
 * A flag as Flipt v2 holds it, for a test's stand-in client. Attachments are what v2 accepts:
 * an object, a list, or none.
 */
export type FeatureFlagsFliptTestFlag =
	| { readonly enabled: boolean; readonly type: "boolean" }
	| {
			/** The variant a rule matched, when the flag is enabled. */
			readonly matched?: string;
			readonly defaultVariant?: string;
			readonly enabled?: boolean;
			readonly type: "variant";
			/** Each variant's key and its attachment (`undefined` for none). */
			readonly variants: Readonly<Record<string, object | undefined>>;
	  };

/**
 * A raw value as the flag Flipt would hold it for the shared contracts: a boolean is a boolean
 * flag; a string is a variant with that key; a number is a variant keyed by its text; an object or
 * list is the attachment of a variant keyed `variant`. Each is the flag's default variant.
 */
export const featureFlagsFliptTestEvaluatorFlagOf = (
	value: unknown,
): FeatureFlagsFliptTestFlag => {
	if (typeof value === "boolean") {
		return { enabled: value, type: "boolean" };
	}
	if (typeof value === "string" || typeof value === "number") {
		const key = String(value);
		return {
			defaultVariant: key,
			enabled: true,
			type: "variant",
			variants: { [key]: undefined },
		};
	}
	return {
		defaultVariant: "variant",
		enabled: true,
		type: "variant",
		variants: {
			variant: typeof value === "object" && value !== null ? value : undefined,
		},
	};
};

const attachmentOf = (attachment: object | undefined): string =>
	attachment === undefined ? "null" : JSON.stringify(attachment);

/**
 * Flipt's evaluation as the real engine (client-js 0.7.0 against Flipt v2.14.2) answers it:
 * - a missing flag throws `invalid request: failed to get flag information default/<key>`;
 * - a flag of the other type throws `invalid request: <key> is not a variant flag` (or `boolean`);
 * - a variant flag with no rule match answers its default variant with `match: false` and
 *   `DEFAULT_EVALUATION_REASON`, and `variantAttachment` `"null"` when it has none;
 * - a disabled flag answers its default variant too, with `FLAG_DISABLED_EVALUATION_REASON`;
 * - a flag with no default variant answers `variantKey: ""` and no attachment.
 */
export const featureFlagsFliptTestEvaluatorCreate = ({
	flagOf,
}: {
	flagOf: (flagKey: string) => FeatureFlagsFliptTestFlag | undefined;
}): FeatureFlagsFliptEvaluator => {
	const get = ({ flagKey }: FeatureFlagsFliptRequest) => {
		const flag = flagOf(flagKey);
		if (flag === undefined) {
			throw new Error(
				`invalid request: failed to get flag information default/${flagKey}`,
			);
		}
		return flag;
	};
	return {
		evaluateBoolean: (request) => {
			const flag = get(request);
			if (flag.type !== "boolean") {
				throw new Error(
					`invalid request: ${request.flagKey} is not a boolean flag`,
				);
			}
			return {
				enabled: flag.enabled,
				reason: flag.enabled
					? "DEFAULT_EVALUATION_REASON"
					: "FLAG_DISABLED_EVALUATION_REASON",
			};
		},
		evaluateVariant: (request) => {
			const flag = get(request);
			if (flag.type !== "variant") {
				throw new Error(
					`invalid request: ${request.flagKey} is not a variant flag`,
				);
			}
			const enabled = flag.enabled ?? true;
			if (enabled && flag.matched !== undefined) {
				return {
					match: true,
					reason: "MATCH_EVALUATION_REASON",
					variantAttachment: attachmentOf(flag.variants[flag.matched]),
					variantKey: flag.matched,
				};
			}
			const key = flag.defaultVariant ?? "";
			const reason = enabled
				? key === ""
					? "UNKNOWN_EVALUATION_REASON"
					: "DEFAULT_EVALUATION_REASON"
				: "FLAG_DISABLED_EVALUATION_REASON";
			return key === ""
				? { match: false, reason, variantKey: "" }
				: {
						match: false,
						reason,
						variantAttachment: attachmentOf(flag.variants[key]),
						variantKey: key,
					};
		},
	};
};
