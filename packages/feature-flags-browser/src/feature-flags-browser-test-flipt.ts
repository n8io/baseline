import type { FeatureFlagContextResolved } from "@n8io/baseline-feature-flags/adapter";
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

const variantOf = (
	value: unknown,
): { variantAttachment: string; variantKey: string } =>
	typeof value === "string"
		? { variantAttachment: "", variantKey: value }
		: { variantAttachment: JSON.stringify(value), variantKey: "variant" };

/**
 * An in-memory stand-in for Flipt's browser client, with the engine's behaviour: a missing flag
 * and a flag of the other type throw. The context a request carries is its entity id, as an
 * `actor`.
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
	const flagOf = (request: { entityId: string; flagKey: string }): unknown => {
		const all = current(
			request.entityId === "" ? {} : { actor: { id: request.entityId } },
		);
		if (!Object.hasOwn(all, request.flagKey)) {
			throw new Error(`flag "default/${request.flagKey}" not found`);
		}
		return all[request.flagKey];
	};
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
			const value = flagOf(request);
			if (typeof value !== "boolean") {
				throw new Error("flag type mismatch: not a boolean flag");
			}
			return { enabled: value, reason: "MATCH_EVALUATION_REASON" };
		},
		evaluateVariant: (request) => {
			requests.push(request);
			const value = flagOf(request);
			if (typeof value === "boolean") {
				throw new Error("flag type mismatch: not a variant flag");
			}
			return {
				match: true,
				reason: "MATCH_EVALUATION_REASON",
				...variantOf(value),
			};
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
