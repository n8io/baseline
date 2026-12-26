// Starts the browser's error reports before the page hydrates, so an error while hydrating is reported too.
// `pnpm piece-remove error-tracking` deletes this file.
import type { ErrorTracking } from "@n8io/baseline-error-tracking";
import { sharedPromiseIgnoreFailure } from "@n8io/baseline-shared";
import { isRouteErrorResponse } from "react-router";
import { errorTrackingBrowserOpen } from "../error-tracking-browser-open.ts";

export const errorTrackingBrowserStartMetaName = "error-reports";

// Errors kept while the client loads; a page that throws more has said enough.
const heldMax = 20;

// The Server logged and reported these itself: an answer such as a 404, and an error from a loader or an
// action, which React Router sends to the browser without its stack.
const serverReported = (error: unknown): boolean =>
	isRouteErrorResponse(error) || (error instanceof Error && !error.stack);

// Returns what HydratedRouter's `onError` calls with each error a route's error boundary shows. Errors
// nothing catches are reported too: here until the client is open, and by the client from then on.
export const errorTrackingBrowserStart = ({
	open = errorTrackingBrowserOpen,
	page,
	target,
}: {
	open?: (options: { path: string }) => Promise<ErrorTracking>;
	page: Pick<Document, "querySelector">;
	target: Pick<EventTarget, "addEventListener" | "removeEventListener">;
}): ((error: unknown) => void) => {
	const path = page
		.querySelector(`meta[name="${errorTrackingBrowserStartMetaName}"]`)
		?.getAttribute("content");
	if (!path) return () => undefined;
	const held: unknown[] = [];
	const opened: { tracking: ErrorTracking | null } = { tracking: null };
	const report = (error: unknown) => {
		if (opened.tracking) opened.tracking.report(error);
		else if (held.length < heldMax) held.push(error);
	};
	const thrown = (event: Event) => {
		// A script from another origin that threw gives no error to report.
		if ("error" in event && event.error) report(event.error);
	};
	const rejected = (event: Event) => {
		if ("reason" in event) report(event.reason);
	};
	target.addEventListener("error", thrown);
	target.addEventListener("unhandledrejection", rejected);
	void sharedPromiseIgnoreFailure({
		promise: open({ path }).then((tracking) => {
			target.removeEventListener("error", thrown);
			target.removeEventListener("unhandledrejection", rejected);
			opened.tracking = tracking;
			for (const error of held.splice(0)) tracking.report(error);
		}),
		reason: "with no client there is nowhere to report that it failed to load",
	});
	return (error) => {
		if (!serverReported(error)) report(error);
	};
};
