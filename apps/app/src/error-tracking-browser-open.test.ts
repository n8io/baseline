// @vitest-environment happy-dom
import { describe, expect, it, onTestFinished } from "vitest";
import type viteConfig from "../vite.config.ts";
import { errorTrackingBrowserOpen } from "./error-tracking-browser-open.ts";

// The release the report posted to the Server names, in a page built with `release`.
const reportedRelease = async (release: string): Promise<unknown> => {
	const bodies: string[] = [];
	const fetchOriginal = globalThis.fetch;
	const releaseOriginal = process.env["APP_RELEASE"];
	onTestFinished(() => {
		globalThis.fetch = fetchOriginal;
		process.env["APP_RELEASE"] = releaseOriginal ?? "";
	});
	// Stands in for the Server's route.
	globalThis.fetch = async (_url, init) => {
		bodies.push(String(init?.body));
		return new Response(null);
	};
	// The build writes this into the page; here Vitest reads it from the environment.
	process.env["APP_RELEASE"] = release;
	{
		await using errorTracking = await errorTrackingBrowserOpen({
			path: "/error-reports",
		});
		errorTracking.report(new Error("boom"));
	}
	expect(bodies).toHaveLength(1);
	return JSON.parse(bodies[0]?.split("\n")[2] ?? "{}").release;
};

describe("errorTrackingBrowserOpen", () => {
	it("names the release the page was built from on a report", async () => {
		await expect(reportedRelease("0f1e2d3c")).resolves.toBe("0f1e2d3c");
	});

	it("names none when the page was built without one", async () => {
		await expect(reportedRelease("")).resolves.toBeUndefined();
	});
});

describe("the page's build", () => {
	it("writes only the release into the page, from the build's environment", async () => {
		const releaseOriginal = process.env["APP_RELEASE"];
		onTestFinished(() => {
			process.env["APP_RELEASE"] = releaseOriginal ?? "";
		});
		process.env["APP_RELEASE"] = "0f1e2d3c";
		// A query gives this load of the config its own module, read after the variable is set.
		const configPath = "../vite.config.ts?release=0f1e2d3c";
		const { default: built } = (await import(configPath)) as {
			default: typeof viteConfig;
		};
		expect(built.define).toEqual({
			"import.meta.env.APP_RELEASE": '"0f1e2d3c"',
		});
	});
});
