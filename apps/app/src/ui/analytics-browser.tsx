// Starts the browser's analytics from the config in the root loader's data. Renders nothing.
// `pnpm piece-remove analytics` deletes this file.
import { useEffect, useMemo } from "react";
import { useRouteLoaderData } from "react-router";
import { z } from "zod";
import { analyticsBrowserStart } from "./analytics-browser-start.ts";
import { analyticsClientConfigSchema } from "./analytics-client-config.ts";

const RootData = z.object({ analytics: analyticsClientConfigSchema });

export const AnalyticsBrowser = () => {
	const data = useRouteLoaderData("root");
	// Parsed again only when the loader's data changes, so the effect restarts only then.
	const config = useMemo(
		() => RootData.safeParse(data).data?.analytics ?? null,
		[data],
	);
	useEffect(
		() =>
			config === null
				? undefined
				: analyticsBrowserStart({ config, target: window }),
		[config],
	);
	return null;
};
