// Unit tests run on memory adapters even where the shell exports real URLs, and every one that
// opens connections keeps analytics, error tracking and feature flags local. Shared by the unit
// projects (`vitest.config.ts`) and their global setup, which resolves the env with these values.
// DO_NOT_TRACK turns off varlock's telemetry: each `varlock load` otherwise hands its events to a
// detached sender that outlives the run (up to 10 s) and writes Node's compile cache into
// node_modules as it exits, which made piece-check's worktree removal fail on a non-empty folder.
export const unitEnv = {
	APP_ENV: "test",
	CACHE_URL: "memory://",
	DATABASE_URL: "memory://",
	DO_NOT_TRACK: "1",
	FLIPT_BROWSER_TOKEN: "",
	FLIPT_TOKEN: "",
	FLIPT_URL: "",
	LAUNCHDARKLY_CLIENT_SIDE_ID: "",
	LAUNCHDARKLY_SDK_KEY: "",
	OPENPANEL_API_URL: "",
	OPENPANEL_CLIENT_ID: "",
	OPENPANEL_CLIENT_SECRET: "",
	SENTRY_DSN: "",
} as const;
