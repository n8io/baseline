// The browser's feature flags: the one place the browser picks LaunchDarkly or Flipt, from the settings
// feature-flags-open.ts sent with the page. `pnpm piece-remove feature-flags` deletes this file.
import type { FeatureFlagsClient } from "@n8io/baseline-feature-flags";
import { flagDefs, flagKinds } from "./flags.ts";

export type AppFeatureFlagsClient = FeatureFlagsClient<
	typeof flagDefs,
	typeof flagKinds
>;

// A vendor's SDK is imported only here, when there is a client to open. Static, its module evaluates on
// every page load, inside entry.client's critical path, even where no client is ever made.
export const featureFlagsBrowserOpen = async ({
	actorId,
	settings,
}: {
	actorId: string;
	settings: Readonly<Record<string, string>>;
}): Promise<AppFeatureFlagsClient | null> => {
	const context = { actor: { id: actorId } };
	if (settings["url"] !== undefined) {
		const { featureFlagsBrowserFliptCreate } = await import(
			"@n8io/baseline-feature-flags-browser/flipt"
		);
		return featureFlagsBrowserFliptCreate({
			context,
			environment: settings["environment"] ?? null,
			flags: flagDefs,
			kinds: flagKinds,
			namespace: settings["namespace"] ?? null,
			url: new URL(settings["url"], globalThis.location.origin).href,
		});
	}
	if (settings["clientSideId"] !== undefined) {
		const { featureFlagsBrowserLaunchDarklyCreate } = await import(
			"@n8io/baseline-feature-flags-browser/launch-darkly"
		);
		return featureFlagsBrowserLaunchDarklyCreate({
			clientSideId: settings["clientSideId"],
			context,
			flags: flagDefs,
			kinds: flagKinds,
		});
	}
	return null;
};
