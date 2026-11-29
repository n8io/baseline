// Opens the browser's feature flags and wraps the app in their Provider. entry.client hydrates what
// this returns. `pnpm piece-remove feature-flags` deletes this file.
import type { FeatureFlagsClient } from "@n8io/baseline-feature-flags";
import type { ReactNode } from "react";
import { flagDefs, flagKinds } from "../flags.ts";
import { FeatureFlagExample } from "./feature-flag-example.tsx";
import { FeatureFlagsProvider } from "./feature-flags.ts";
import {
	type FeatureFlagsClientConfig,
	type FeatureFlagsClientPage,
	featureFlagsClientConfigRead,
} from "./feature-flags-client-config.ts";

export type AppFeatureFlagsClient = FeatureFlagsClient<
	typeof flagDefs,
	typeof flagKinds
>;

// No config, no client: nothing is requested and every flag reads as its fallback. The LaunchDarkly
// SDK is imported only here, when there is a client to open. Static, its module evaluates on every
// page load, inside entry.client's critical path, even where no client is ever made.
export const featureFlagsBrowserClientCreate = async (
	config: FeatureFlagsClientConfig,
): Promise<AppFeatureFlagsClient | null> => {
	if (config === null) {
		return null;
	}
	const { featureFlagsBrowserLaunchDarklyCreate } = await import(
		"@n8io/baseline-feature-flags-browser"
	);
	return featureFlagsBrowserLaunchDarklyCreate({
		clientSideId: config.clientSideId,
		context: { actor: { id: config.actorId } },
		flags: flagDefs,
		kinds: flagKinds,
	});
};

// Waits for the flags to settle (at most two seconds, whatever the outcome), so the first client
// render reads the same values the server rendered. React renders the declared fallbacks while it
// hydrates, then the live values, so a flag never causes a hydration mismatch.
export const featureFlagsBrowserWrap = async ({
	client,
	tree,
}: {
	client: AppFeatureFlagsClient | null;
	tree: ReactNode;
}): Promise<ReactNode> => {
	if (client === null) {
		return tree;
	}
	// EXPERIMENT (timing only, not for merge): hydrate without waiting for the flags.
	const ready = false;
	void client.ready;
	return (
		<FeatureFlagsProvider flags={client.flags} ready={ready}>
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
