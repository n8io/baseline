// Hydrates the app. A block marked with a Piece's name belongs to that Piece.
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter, type HydratedRouterProps } from "react-router/dom";
import { errorTrackingBrowserStart } from "./error-tracking-browser-start.ts";
import { featureFlagsBrowserStart } from "./feature-flags-browser.tsx";

const routerProps: HydratedRouterProps = {
	// piece-start: error-tracking
	// First, so an error in anything below is reported.
	onError: errorTrackingBrowserStart({ page: document, target: window }),
	// piece-end: error-tracking
};
const router = <HydratedRouter {...routerProps} />;

const tree =
	// piece-start: feature-flags
	// The client keeps the Actor the page loaded with: signing in or out is a full page load through
	// the server, so the page's Actor never changes under it.
	(await featureFlagsBrowserStart({ page: document, tree: router })) ??
	// piece-end: feature-flags
	router;

startTransition(() => {
	hydrateRoot(document, <StrictMode>{tree}</StrictMode>);
});
