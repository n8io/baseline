import {
	actorContext,
	authnExpiresAtContext,
} from "@n8io/baseline-authn-client";
import { authnClientRefreshMiddleware } from "@n8io/baseline-authn-client/browser";
import { type ReactNode, use } from "react";
import {
	isRouteErrorResponse,
	Links,
	Meta,
	Outlet,
	Scripts,
	ScrollRestoration,
} from "react-router";
import type { Route } from "./+types/root.ts";
import { AnalyticsBrowser } from "./analytics-browser.tsx";
import { analyticsClientConfigGet } from "./analytics-client-config.ts";
import appCss from "./app.css?url";
import { assetReloadListen } from "./asset-reload-listen.ts";
import { browserClientsContext } from "./browser-clients-context.ts";
import { PageTitle } from "./components/page.tsx";
import { CspNonce } from "./csp-nonce.ts";
import { ErrorTrackingPathMeta } from "./error-tracking-path-meta.tsx";
import { featureFlagsClientConfigGet } from "./feature-flags-client-config.ts";
import { FeatureFlagsConfigScript } from "./feature-flags-config-script.tsx";

export const links: Route.LinksFunction = () => [
	{ href: appCss, rel: "stylesheet" },
];

// authnClientRefreshMiddleware reads `authnExpiresAt` from this loader's data.
export const loader = ({ context }: Route.LoaderArgs) => ({
	authnExpiresAt: context.get(authnExpiresAtContext),
	// piece-start: analytics
	analytics: analyticsClientConfigGet({
		actor: context.get(actorContext),
		settings: context.get(browserClientsContext)["analytics"]?.client,
	}),
	// piece-end: analytics
	// piece-start: error-tracking
	errorTrackingPath: context.get(browserClientsContext)["errorTracking"]
		?.client?.["path"],
	// piece-end: error-tracking
	// piece-start: feature-flags
	featureFlags: featureFlagsClientConfigGet({
		actor: context.get(actorContext),
		settings: context.get(browserClientsContext)["featureFlags"]?.client,
	}),
	// piece-end: feature-flags
});

export const clientMiddleware: Route.ClientMiddlewareFunction[] = [
	authnClientRefreshMiddleware,
];

export const Layout = ({ children }: { children: ReactNode }) => (
	<html lang="en">
		<head>
			<meta charSet="utf-8" />
			<meta content="width=device-width, initial-scale=1" name="viewport" />
			{/* Before <Links>, so it is listening when the first stylesheet fails to load. */}
			<script
				// biome-ignore lint/security/noDangerouslySetInnerHtml: our own function's source, no input
				dangerouslySetInnerHTML={{ __html: `(${assetReloadListen})()` }}
				nonce={use(CspNonce)}
				suppressHydrationWarning
			/>
			{
				// piece-start: error-tracking
				<ErrorTrackingPathMeta />
				// piece-end: error-tracking
			}
			{
				// piece-start: feature-flags
				<FeatureFlagsConfigScript />
				// piece-end: feature-flags
			}
			<Meta />
			<Links />
		</head>
		<body className="min-h-dvh bg-background text-foreground antialiased">
			{children}
			{
				// piece-start: analytics
				<AnalyticsBrowser />
				// piece-end: analytics
			}
			<ScrollRestoration />
			<Scripts />
		</body>
	</html>
);

export default function App() {
	return <Outlet />;
}

// Thrown failures land here. Production shows a generic message; handleError logs the details.
export const ErrorBoundary = ({ error }: Route.ErrorBoundaryProps) => {
	const known = isRouteErrorResponse(error);
	const title = known ? `${error.status} ${error.statusText}` : "Error";
	const message =
		known && error.status === 404
			? "This page does not exist."
			: "Something went wrong.";
	const stack =
		import.meta.env.DEV && error instanceof Error ? error.stack : undefined;
	return (
		<main className="mx-auto max-w-2xl p-6">
			<PageTitle>{title}</PageTitle>
			<p className="mt-2 text-muted-foreground">{message}</p>
			{stack && (
				<pre className="mt-4 overflow-x-auto rounded-md bg-muted p-4 text-sm">
					{stack}
				</pre>
			)}
		</main>
	);
};
