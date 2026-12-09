import { describe, expect, it } from "vitest";
import {
	type FeatureFlagsFliptEvaluator,
	featureFlagsFliptRead,
} from "./feature-flags-flipt-read.ts";

// Each answer below is what `@flipt-io/flipt-client-js` 0.7.0 returned from Flipt v2.14.2 for a
// flag created through its resources API, trimmed to the fields a read uses.
const answers: Record<
	string,
	| { boolean: { enabled: boolean; reason: string } }
	| {
			variant: {
				match: boolean;
				reason: string;
				variantAttachment?: string;
				variantKey: string;
			};
	  }
	| { error: string }
> = {
	"bool-off": {
		boolean: { enabled: false, reason: "FLAG_DISABLED_EVALUATION_REASON" },
	},
	"bool-on": {
		boolean: { enabled: true, reason: "DEFAULT_EVALUATION_REASON" },
	},
	nope: {
		error: "invalid request: failed to get flag information default/nope",
	},
	"var-disabled-default": {
		variant: {
			match: false,
			reason: "FLAG_DISABLED_EVALUATION_REASON",
			variantAttachment: "null",
			variantKey: "blue",
		},
	},
	"var-list": {
		variant: {
			match: false,
			reason: "DEFAULT_EVALUATION_REASON",
			variantAttachment: "[1,2]",
			variantKey: "v",
		},
	},
	"var-match": {
		variant: {
			match: true,
			reason: "MATCH_EVALUATION_REASON",
			variantAttachment: '{"value":9}',
			variantKey: "hi",
		},
	},
	"var-nodefault": {
		variant: {
			match: false,
			reason: "UNKNOWN_EVALUATION_REASON",
			variantKey: "",
		},
	},
	"var-num": {
		variant: {
			match: false,
			reason: "DEFAULT_EVALUATION_REASON",
			variantAttachment: "null",
			variantKey: "25",
		},
	},
	"var-obj": {
		variant: {
			match: false,
			reason: "DEFAULT_EVALUATION_REASON",
			variantAttachment: '{"a":1,"value":7}',
			variantKey: "v",
		},
	},
	"var-plain": {
		variant: {
			match: false,
			reason: "DEFAULT_EVALUATION_REASON",
			variantAttachment: "null",
			variantKey: "blue",
		},
	},
};

const evaluator: FeatureFlagsFliptEvaluator = {
	evaluateBoolean: ({ flagKey }) => {
		const answer = answers[flagKey];
		if (answer !== undefined && "boolean" in answer) {
			return answer.boolean;
		}
		throw new Error(
			answer !== undefined && "error" in answer
				? answer.error
				: `invalid request: ${flagKey} is not a boolean flag`,
		);
	},
	evaluateVariant: ({ flagKey }) => {
		const answer = answers[flagKey];
		if (answer !== undefined && "variant" in answer) {
			return answer.variant;
		}
		throw new Error(
			answer !== undefined && "error" in answer
				? answer.error
				: `invalid request: ${flagKey} is not a variant flag`,
		);
	},
};

const read = (key: string, fallback: unknown) =>
	featureFlagsFliptRead({
		attributes: { "actor.id": "a1" },
		entityId: "a1",
		evaluator,
		fallback,
		key,
	});

describe("featureFlagsFliptRead", () => {
	it("reads a boolean flag, disabled too", () => {
		expect(read("bool-on", false)).toEqual({
			found: true,
			reason: "DEFAULT_EVALUATION_REASON",
			value: true,
			variant: null,
		});
		expect(read("bool-off", true)).toMatchObject({ found: true, value: false });
	});

	it("reads a string as the variant key, the default variant when no rule matched", () => {
		expect(read("var-plain", "red")).toEqual({
			found: true,
			reason: "DEFAULT_EVALUATION_REASON",
			value: "blue",
			variant: "blue",
		});
		expect(read("var-match", "red")).toMatchObject({ value: "hi" });
	});

	it("reads a disabled flag's default variant", () => {
		expect(read("var-disabled-default", "red")).toEqual({
			found: true,
			reason: "FLAG_DISABLED_EVALUATION_REASON",
			value: "blue",
			variant: "blue",
		});
	});

	it("reads the declared value for a flag with no variant to give", () => {
		expect(read("var-nodefault", "red")).toEqual({
			found: true,
			reason: "UNKNOWN_EVALUATION_REASON",
			value: "red",
			variant: null,
		});
	});

	it("reads a number from a numeric key, or from the attachment's value first", () => {
		expect(read("var-num", 10)).toMatchObject({ found: true, value: 25 });
		expect(read("var-match", 10)).toMatchObject({ found: true, value: 9 });
		expect(read("var-obj", 10)).toMatchObject({ found: true, value: 7 });
	});

	it("reads wrongType for a number that neither the key nor the attachment spells", () => {
		expect(read("var-plain", 10)).toEqual({
			found: false,
			reason: "wrongType",
		});
		expect(read("var-list", 10)).toEqual({ found: false, reason: "wrongType" });
	});

	it("reads an object from the attachment, and a list only for a list fallback", () => {
		expect(read("var-obj", {})).toMatchObject({ value: { a: 1, value: 7 } });
		expect(read("var-list", {})).toEqual({ found: false, reason: "wrongType" });
		expect(read("var-list", [])).toMatchObject({ value: [1, 2] });
		expect(read("var-plain", {})).toEqual({
			found: false,
			reason: "wrongType",
		});
	});

	it("maps the engine's errors by their words", () => {
		expect(read("nope", true)).toEqual({ found: false, reason: "notFound" });
		expect(read("nope", "x")).toEqual({ found: false, reason: "notFound" });
		expect(read("var-plain", true)).toEqual({
			found: false,
			reason: "wrongType",
		});
		expect(read("bool-on", "x")).toEqual({ found: false, reason: "wrongType" });
		expect(
			featureFlagsFliptRead({
				attributes: {},
				entityId: "a1",
				evaluator: {
					...evaluator,
					evaluateBoolean: () => {
						throw new Error("boom");
					},
				},
				fallback: true,
				key: "bool-on",
			}),
		).toEqual({ found: false, reason: "vendorError" });
	});
});
