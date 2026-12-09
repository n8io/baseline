// Copied from packages/feature-flags-server/src/feature-flags-server-flipt-read.ts; keep the two in step.
import type { FeatureFlagRead } from "@n8io/baseline-feature-flags/adapter";

/** The part of Flipt's client a read uses, so a test can stand in for it. */
export type FeatureFlagsBrowserFliptEvaluator = {
	evaluateBoolean(request: {
		context: Record<string, string>;
		entityId: string;
		flagKey: string;
	}): { enabled: boolean; reason: string };
	evaluateVariant(request: {
		context: Record<string, string>;
		entityId: string;
		flagKey: string;
	}): {
		match: boolean;
		reason: string;
		variantAttachment: string;
		variantKey: string;
	};
};

const parse = (text: string): unknown => {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
};

// A number is the variant's JSON attachment (`3`), or else a variant key that spells one (`"3"`).
const numberOf = ({
	attachment,
	variantKey,
}: {
	attachment: string;
	variantKey: string;
}): number | undefined => {
	const value =
		attachment.trim() === ""
			? variantKey.trim() === ""
				? undefined
				: Number(variantKey)
			: parse(attachment);
	return typeof value === "number" && Number.isFinite(value)
		? value
		: undefined;
};

// An object is the variant's JSON attachment. An array only where the fallback is one.
const objectOf = ({
	attachment,
	fallback,
}: {
	attachment: string;
	fallback: unknown;
}): unknown => {
	const value = parse(attachment);
	return typeof value === "object" &&
		value !== null &&
		(!Array.isArray(value) || Array.isArray(fallback))
		? value
		: undefined;
};

// The engine throws on a flag it does not have and on one of the other type, in words.
const failureOf = (error: unknown): FeatureFlagRead => {
	const message = error instanceof Error ? error.message : "";
	if (/not found/i.test(message)) {
		return { found: false, reason: "notFound" };
	}
	return /mismatch|not a (boolean|variant)/i.test(message)
		? { found: false, reason: "wrongType" }
		: { found: false, reason: "vendorError" };
};

const variantRead = ({
	evaluator,
	fallback,
	request,
}: {
	evaluator: FeatureFlagsBrowserFliptEvaluator;
	fallback: unknown;
	request: Parameters<FeatureFlagsBrowserFliptEvaluator["evaluateVariant"]>[0];
}): FeatureFlagRead => {
	const { match, reason, variantAttachment, variantKey } =
		evaluator.evaluateVariant(request);
	if (!match) {
		// A disabled flag, or one no segment matched: the declared value, with Flipt's reason.
		return { found: true, reason, value: fallback, variant: null };
	}
	const value: unknown = (() => {
		switch (typeof fallback) {
			case "string":
				return variantKey;
			case "number":
				return numberOf({ attachment: variantAttachment, variantKey });
			default:
				return objectOf({ attachment: variantAttachment, fallback });
		}
	})();
	return value === undefined
		? { found: false, reason: "wrongType" }
		: { found: true, reason, value, variant: variantKey };
};

/**
 * Reads one flag from Flipt's client. Flipt has boolean and variant flags only, so the declared
 * fallback's type picks the evaluation: a boolean fallback reads a boolean flag; a string one a
 * variant flag's key; a number one its JSON attachment (`3`), or a key that spells a number; an
 * object one its JSON attachment. Anything else, and an error from the engine, is a fallback.
 */
export const featureFlagsBrowserFliptRead = ({
	attributes,
	entityId,
	evaluator,
	fallback,
	key,
}: {
	attributes: Readonly<Record<string, string>>;
	entityId: string;
	evaluator: FeatureFlagsBrowserFliptEvaluator;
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
