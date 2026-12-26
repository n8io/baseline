// Puts the path for error reports in the page's HTML, where entry.client reads it before React Router has
// built any state. `pnpm piece-remove error-tracking` deletes this file.
import { useRouteLoaderData } from "react-router";
import { z } from "zod";
import { errorTrackingBrowserStartMetaName } from "./error-tracking-browser-start.ts";

const RootData = z.object({ errorTrackingPath: z.string() });

export const ErrorTrackingPathMeta = () => {
	const path = RootData.safeParse(useRouteLoaderData("root")).data
		?.errorTrackingPath;
	return path ? (
		<meta content={path} name={errorTrackingBrowserStartMetaName} />
	) : null;
};
