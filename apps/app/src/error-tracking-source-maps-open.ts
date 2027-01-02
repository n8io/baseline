// Gives the error tracker the page's source maps while `pnpm build` runs, so an Error report shows the
// source line. The one place the build picks Sentry; only vite.config.ts imports it.
// `pnpm piece-remove error-tracking` deletes this file.
import { parseEnv } from "node:util";
import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";

// The release the upload names, so Sentry ties each map and report to one build. None without it.
export const errorTrackingSourceMapsOpenReleaseCreate = (
	name: string | null | undefined,
) => ({
	create: Boolean(name),
	finalize: false,
	inject: false,
	setCommits: false as const,
	...(name ? { name } : {}),
});

// `buildEnv` is .env lines with SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT, and SENTRY_URL for a
// self-hosted Sentry. Without a token it is null, and the build is as if this were not here. The build
// output holds no map either way: vite.config.ts writes none for the server, and the plugin deletes the
// page's. Set no `sourcemaps.ignore` or `sourcemaps.assets` here: the plugin's matcher fails on glob 15.
// A failed upload is logged and does not fail the build.
export const errorTrackingSourceMapsOpen = ({
	buildEnv,
	release,
}: {
	buildEnv: string | undefined;
	release?: string | null;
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
				release: errorTrackingSourceMapsOpenReleaseCreate(release),
				telemetry: false,
				...(org && { org }),
				...(project && { project }),
				...(url && { url }),
			})
		: null;
};
