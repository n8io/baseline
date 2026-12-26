import { renderToString } from "react-dom/server";
import {
	createStaticHandler,
	createStaticRouter,
	StaticRouterProvider,
} from "react-router";
import { describe, expect, it } from "vitest";
import { ErrorTrackingPathMeta } from "./error-tracking-path-meta.tsx";

// The HTML of a root route whose loader sends `errorTrackingPath`.
const render = async (errorTrackingPath: string | null): Promise<string> => {
	const routes = [
		{
			Component: ErrorTrackingPathMeta,
			id: "root",
			loader: () => ({ errorTrackingPath }),
			path: "/",
		},
	];
	const context = await createStaticHandler(routes).query(
		new Request("http://localhost/"),
	);
	if (context instanceof Response) {
		throw new Error("expected a render, got a redirect");
	}
	return renderToString(
		<StaticRouterProvider
			context={context}
			hydrate={false}
			router={createStaticRouter(routes, context)}
		/>,
	);
};

describe("ErrorTrackingPathMeta", () => {
	it("names the path where entry.client reads it", async () => {
		expect(await render("/error-reports")).toContain(
			'<meta content="/error-reports" name="error-reports"/>',
		);
	});

	it("writes nothing when errors are not reported", async () => {
		expect(await render(null)).not.toContain("<meta");
	});
});
