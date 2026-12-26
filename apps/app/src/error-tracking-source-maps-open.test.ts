import { describe, expect, it } from "vitest";
import { errorTrackingSourceMapsOpen } from "./error-tracking-source-maps-open.ts";

describe("errorTrackingSourceMapsOpen", () => {
	it("adds the upload to a build that has a token", () => {
		const plugins = errorTrackingSourceMapsOpen({
			buildEnv: "SENTRY_AUTH_TOKEN=token\nSENTRY_ORG=org\nSENTRY_PROJECT=app",
		});
		expect(plugins).toContainEqual(
			expect.objectContaining({ name: "sentry-vite-plugin" }),
		);
	});

	it.each([undefined, "", "OTHER=value"])(
		"adds nothing when the build's variables are %j",
		(buildEnv) => {
			expect(errorTrackingSourceMapsOpen({ buildEnv })).toBeNull();
		},
	);
});
