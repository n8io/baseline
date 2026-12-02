import type { Actor } from "@n8io/baseline-authn";
import type { FeatureFlagsHandle } from "@n8io/baseline-feature-flags";
import type { AppFeatureFlags } from "./feature-flags-open.ts";
import type { flagDefs } from "./flags.ts";

// The flags for one request's Actor. Build it per request and drop it: a context is complete and
// never kept or merged.
export const featureFlagsForActor = ({
	actor,
	featureFlags,
}: {
	actor: Actor;
	featureFlags: AppFeatureFlags;
}): FeatureFlagsHandle<typeof flagDefs> =>
	featureFlags.context({ actor: { id: actor.id } });
