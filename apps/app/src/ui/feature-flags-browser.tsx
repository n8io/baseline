// Opens the browser's feature flags and wraps the app in their Provider. entry.client hydrates what
// this returns. `pnpm piece-remove feature-flags` deletes this file.
import type { ReactNode } from "react";
import {
	type AppFeatureFlagsClient,
	featureFlagsBrowserOpen,
} from "../feature-flags-browser-open.ts";
import { FeatureFlagExample } from "./feature-flag-example.tsx";
import { FeatureFlagsProvider } from "./feature-flags.ts";
import {
	type FeatureFlagsClientConfig,
	type FeatureFlagsClientPage,
	featureFlagsClientConfigRead,
} from "./feature-flags-client-config.ts";

export type { AppFeatureFlagsClient };

// No config, no client: nothing is requested and every flag reads as its fallback. The flag
// service's SDK is imported only in feature-flags-browser-open.ts, when there is a client to open.
export const featureFlagsBrowserClientCreate = async (
	config: FeatureFlagsClientConfig,
): Promise<AppFeatureFlagsClient | null> =>
	config === null ? null : featureFlagsBrowserOpen(config);

// Wraps the app in the Provider without waiting for the flags: the first render reads each flag as its
// declared fallback, which is the markup the server rendered, and each read updates when its flag
// settles. Waiting here held hydration for up to two seconds on every detail page.
export const featureFlagsBrowserWrap = ({
	client,
	tree,
}: {
	client: AppFeatureFlagsClient | null;
	tree: ReactNode;
}): ReactNode => {
	if (client === null) {
		return tree;
	}
	return (
		<FeatureFlagsProvider flags={client.flags}>
			<FeatureFlagExample />
			{tree}
		</FeatureFlagsProvider>
	);
};

// What entry.client hydrates: reads the config from the page the server sent, opens the client it
// asks for and wraps the app. It reads the page and nothing else: React Router has built no state
// when entry.client runs, so its own globals are empty (A35 keeps entry.client from reading them).
export const featureFlagsBrowserStart = async ({
	create = featureFlagsBrowserClientCreate,
	page,
	tree,
}: {
	create?: (
		config: FeatureFlagsClientConfig,
	) => AppFeatureFlagsClient | null | Promise<AppFeatureFlagsClient | null>;
	page: FeatureFlagsClientPage;
	tree: ReactNode;
}): Promise<ReactNode> =>
	featureFlagsBrowserWrap({
		client: await create(featureFlagsClientConfigRead(page)),
		tree,
	});
