import { describe, expect, it } from "vitest";
import { featureFlagsServerLaunchDarklyContext } from "./feature-flags-server-launch-darkly-context.ts";

describe("featureFlagsServerLaunchDarklyContext", () => {
	it("sends a context with no kinds as one anonymous user, since LaunchDarkly rejects an empty multi-kind context", () => {
		expect(featureFlagsServerLaunchDarklyContext({})).toStrictEqual({
			anonymous: true,
			kind: "user",
			targetingKey: "anonymous",
		});
	});

	it("keeps a multi-kind context with an entry for each kind", () => {
		expect(
			featureFlagsServerLaunchDarklyContext({
				user: { attributes: { plan: "pro" }, id: "alice" },
			}),
		).toStrictEqual({
			kind: "multi",
			user: { plan: "pro", targetingKey: "alice" },
		});
	});
});
