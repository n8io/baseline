import type { ClientOptions } from "@flipt-io/flipt-client-js/browser";
import type { FeatureFlagsBrowserFliptOptions } from "./feature-flags-browser-flipt-types.ts";

const retryMsDefault = 5000;
// boundary: the client's types leave its FetchMode enum out, so the member is named by its value
const fetchModeStreaming = "streaming" as ClientOptions["fetchMode"];

/**
 * What `featureFlagsBrowserFliptCreate` hands the source and Flipt's client, its defaults applied:
 * the client streams, in the `default` namespace and environment, for the `actor` kind, and
 * retries every 5000 ms.
 */
export const featureFlagsBrowserFliptSourceOptionsCreate = ({
	entityKind,
	environment,
	namespace,
	retryMs,
	url,
	vendor,
}: {
	readonly url: string;
} & {
	readonly [K in
		| "entityKind"
		| "environment"
		| "namespace"
		| "retryMs"
		| "vendor"]?: FeatureFlagsBrowserFliptOptions<never, never>[K] | undefined;
}): {
	readonly clientOptions: ClientOptions;
	readonly entityKind: string;
	readonly retryMs: number;
} => ({
	clientOptions: {
		...vendor,
		environment: environment ?? "default",
		fetchMode: fetchModeStreaming,
		namespace: namespace ?? "default",
		url,
	},
	entityKind: entityKind ?? "actor",
	retryMs: retryMs ?? retryMsDefault,
});
