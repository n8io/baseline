import type { ClientOptions } from "@flipt-io/flipt-client-js/node";
import type { FeatureFlagsServerFliptOptions } from "./feature-flags-server-flipt-types.ts";

const retryMsDefault = 5000;
// boundary: the client's types leave its FetchMode enum out, so the member is named by its value
const fetchModeStreaming = "streaming" as ClientOptions["fetchMode"];

/**
 * What `featureFlagsServerFliptCreate` hands the source and Flipt's client, its defaults applied:
 * the client streams, in the `default` namespace and environment, for the `actor` kind, and
 * retries every 5000 ms.
 */
export const featureFlagsServerFliptSourceOptionsCreate = ({
	clientToken,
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
		| "clientToken"
		| "entityKind"
		| "environment"
		| "namespace"
		| "retryMs"
		| "vendor"]?: FeatureFlagsServerFliptOptions<never, never>[K] | undefined;
}): {
	readonly clientOptions: ClientOptions;
	readonly entityKind: string;
	readonly retryMs: number;
} => ({
	clientOptions: {
		...vendor,
		...(clientToken != null && { authentication: { clientToken } }),
		environment: environment ?? "default",
		fetchMode: fetchModeStreaming,
		namespace: namespace ?? "default",
		url,
	},
	entityKind: entityKind ?? "actor",
	retryMs: retryMs ?? retryMsDefault,
});
