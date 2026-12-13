import type { FeatureFlagRead } from "./feature-flags-resolve-types.ts";

/** One evaluation request, as Flipt's client takes it. */
export type FeatureFlagsFliptRequest = {
	context: Record<string, string>;
	entityId: string;
	flagKey: string;
};

/** The part of Flipt's client a read uses, so a test can stand in for it. */
export type FeatureFlagsFliptEvaluator = {
	evaluateBoolean(request: FeatureFlagsFliptRequest): {
		enabled: boolean;
		reason: string;
	};
	evaluateVariant(request: FeatureFlagsFliptRequest): {
		match: boolean;
		reason: string;
		/** A JSON text: `"null"` when the variant has none; absent when no variant came back. */
		variantAttachment?: string;
		/** Empty when the flag has no variant to give: disabled or without a default. */
		variantKey: string;
	};
};

const parse = (text: string | undefined): unknown => {
	try {
		return JSON.parse(text ?? "null");
	} catch {
		return undefined;
	}
};

// A number is the variant's attachment object `{"value": 3}` (Flipt v2 takes an object, a list or
// null as an attachment, never a bare number), or else a variant key that spells one (`"3"`).
const numberOf = ({
	attachment,
	variantKey,
}: {
	attachment: unknown;
	variantKey: string;
}): number | undefined => {
	const value =
		typeof attachment === "object" && attachment !== null
			? "value" in attachment
				? attachment.value
				: undefined
			: variantKey.trim() === ""
				? undefined
				: Number(variantKey);
	return typeof value === "number" && Number.isFinite(value)
		? value
		: undefined;
};

// An object is the variant's attachment. A list only where the fallback is one.
const objectOf = ({
	attachment,
	fallback,
}: {
	attachment: unknown;
	fallback: unknown;
}): unknown =>
	typeof attachment === "object" &&
	attachment !== null &&
	(!Array.isArray(attachment) || Array.isArray(fallback))
		? attachment
		: undefined;

// The engine throws, in words, for a flag it does not have ("failed to get flag information
// default/nope") and for one of the other type ("x is not a variant flag").
const failureOf = (error: unknown): FeatureFlagRead => {
	const message = error instanceof Error ? error.message : "";
	if (/failed to get flag information/i.test(message)) {
		return { found: false, reason: "notFound" };
	}
	return /not a (boolean|variant) flag/i.test(message)
		? { found: false, reason: "wrongType" }
		: { found: false, reason: "vendorError" };
};

const variantRead = ({
	evaluator,
	fallback,
	request,
}: {
	evaluator: FeatureFlagsFliptEvaluator;
	fallback: unknown;
	request: FeatureFlagsFliptRequest;
}): FeatureFlagRead => {
	const { reason, variantAttachment, variantKey } =
		evaluator.evaluateVariant(request);
	if (variantKey === "") {
		// Flipt has no variant to give (a flag with no default that no rule matched): the declared value.
		return { found: true, reason, value: fallback, variant: null };
	}
	// `match` is false for the flag's default variant (`DEFAULT_EVALUATION_REASON`); the variant is
	// the answer all the same, as it is for a disabled flag that has a default variant.
	const attachment = parse(variantAttachment);
	const value: unknown = (() => {
		switch (typeof fallback) {
			case "string":
				return variantKey;
			case "number":
				return numberOf({ attachment, variantKey });
			default:
				return objectOf({ attachment, fallback });
		}
	})();
	return value === undefined
		? { found: false, reason: "wrongType" }
		: { found: true, reason, value, variant: variantKey };
};

/**
 * Reads one flag from Flipt's client. Flipt has boolean and variant flags only, so the declared
 * fallback's type picks the evaluation: a boolean fallback reads a boolean flag; a string one a
 * variant flag's key; a number one the variant's attachment `{"value": 3}`, or a key that spells a
 * number (`"3"`); an object one its attachment. A variant is what Flipt answers, its default
 * variant too; a flag with no variant to give reads as the fallback. Anything else, and an error
 * from the engine, is a fallback.
 */
export const featureFlagsFliptRead = ({
	attributes,
	entityId,
	evaluator,
	fallback,
	key,
}: {
	attributes: Readonly<Record<string, string>>;
	entityId: string;
	evaluator: FeatureFlagsFliptEvaluator;
	fallback: unknown;
	key: string;
}): FeatureFlagRead => {
	const request = { context: { ...attributes }, entityId, flagKey: key };
	try {
		return typeof fallback === "boolean"
			? (() => {
					const { enabled, reason } = evaluator.evaluateBoolean(request);
					return { found: true, reason, value: enabled, variant: null };
				})()
			: variantRead({ evaluator, fallback, request });
	} catch (error) {
		return failureOf(error);
	}
};
