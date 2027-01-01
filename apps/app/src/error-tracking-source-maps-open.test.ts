import { describe, expect, it } from "vitest";
import {
	errorTrackingSourceMapsOpen,
	errorTrackingSourceMapsOpenReleaseCreate,
} from "./error-tracking-source-maps-open.ts";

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

describe("errorTrackingSourceMapsOpenReleaseCreate", () => {
	it("uploads the source maps under the build's release", () => {
		expect(errorTrackingSourceMapsOpenReleaseCreate("0f1e2d3c")).toEqual({
			create: true,
			finalize: false,
			inject: false,
			name: "0f1e2d3c",
			setCommits: false,
		});
	});

	it.each([undefined, null, ""])(
		"creates no release when the build's release is %j",
		(name) => {
			expect(errorTrackingSourceMapsOpenReleaseCreate(name)).toEqual({
				create: false,
				finalize: false,
				inject: false,
				setCommits: false,
			});
		},
	);
});
