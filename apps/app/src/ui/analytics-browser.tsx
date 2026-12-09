// Starts the browser's analytics from the config in the root loader's data. Renders nothing.
// `pnpm piece-remove analytics` deletes this file.
import { useEffect } from "react";
import { useRouteLoaderData } from "react-router";
import { z } from "zod";
import { analyticsBrowserStart } from "./analytics-browser-start.ts";
import { analyticsClientConfigSchema } from "./analytics-client-config.ts";

const RootData = z.object({ analytics: analyticsClientConfigSchema });

export const AnalyticsBrowser = () => {
	const config = RootData.safeParse(useRouteLoaderData("root")).data?.analytics;
	const actorId = config?.actorId;
	const apiUrl = config?.apiUrl ?? null;
	const clientId = config?.clientId;
	useEffect(
		() =>
			actorId !== undefined && clientId !== undefined
				? analyticsBrowserStart({
						config: { actorId, apiUrl, clientId },
						target: window,
					})
				: undefined,
		[actorId, apiUrl, clientId],
	);
	return null;
};
