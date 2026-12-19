// Opens the browser's analytics, tracks the page opening and closes the client when the page hides.
// `pnpm piece-remove analytics` deletes this file.
import type { Analytics } from "@n8io/baseline-analytics";
import { sharedPromiseIgnoreFailure } from "@n8io/baseline-shared";
import { analyticsBrowserOpen } from "../analytics-browser-open.ts";
import type { AnalyticsClientConfig } from "./analytics-client-config.ts";

type ConfigPresent = NonNullable<AnalyticsClientConfig>;

// Tracks `app.opened` and returns what stops it. close() sends what is buffered with `fetch` keepalive,
// so it runs on `pagehide`, when the page may be gone before a later send could finish. A client that
// cannot be made sends nothing: analytics never breaks a page.
export const analyticsBrowserStart = ({
	config,
	create = analyticsBrowserOpen,
	target,
}: {
	config: ConfigPresent;
	create?: (options: {
		settings: ConfigPresent["settings"];
	}) => Promise<Analytics | null>;
	target: Pick<EventTarget, "addEventListener" | "removeEventListener">;
}): (() => void) => {
	const opened = sharedPromiseIgnoreFailure({
		promise: create({ settings: config.settings }).then((analytics) => {
			analytics?.track({ actorId: config.actorId, name: "app.opened" });
			return analytics;
		}),
		reason:
			"analytics is optional in the browser and has no logger, so a failed open means none",
	});
	const close = () => {
		void sharedPromiseIgnoreFailure({
			promise: opened.then((analytics) => analytics?.close()),
			reason: "closing runs on page hide, where nothing can report a failure",
		});
	};
	target.addEventListener("pagehide", close);
	return () => {
		target.removeEventListener("pagehide", close);
		close();
	};
};
