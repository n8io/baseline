// Gives the error tracker the page's source maps while `pnpm build` runs, so an Error report shows the
// source line. The one place the build picks Sentry; only vite.config.ts imports it.
// `pnpm piece-remove error-tracking` deletes this file.
import { parseEnv } from "node:util";
import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";

// `buildEnv` is .env lines with SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT, and SENTRY_URL for a
// self-hosted Sentry. Without a token it is null, and the build is as if this were not here. The build
// output holds no map either way. A failed upload is logged and does not fail the build.
export const errorTrackingSourceMapsOpen = ({
	buildEnv,
}: {
	buildEnv: string | undefined;
}) => {
	const {
		SENTRY_AUTH_TOKEN: authToken,
		SENTRY_ORG: org,
		SENTRY_PROJECT: project,
		SENTRY_URL: url,
	} = parseEnv(buildEnv ?? "");
	return authToken
		? sentryVitePlugin({
				authToken,
				release: {
					create: false,
					finalize: false,
					inject: false,
					setCommits: false,
				},
				sourcemaps: { ignore: "build/server/**" },
				telemetry: false,
				...(org && { org }),
				...(project && { project }),
				...(url && { url }),
			})
		: null;
};
