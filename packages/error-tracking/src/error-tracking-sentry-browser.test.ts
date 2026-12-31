// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { errorTrackingSentryBrowserCreate } from "./error-tracking-sentry-browser.ts";

type Report = {
	breadcrumbs?: { category?: string; message?: string }[];
	exception?: { values?: { type?: string }[] };
	release?: string;
};

const fetchOriginal = globalThis.fetch;

// Stands in for the relay: keeps each URL and report.
const relayCatch = () => {
	const sent: { report: Report; type: string; url: string }[] = [];
	globalThis.fetch = async (url, init) => {
		const [, item, report] = String(init?.body).split("\n");
		sent.push({
			report: JSON.parse(report ?? "{}"),
			type: JSON.parse(item ?? "{}").type,
			url: String(url),
		});
		return new Response(null);
	};
	return sent;
};

afterEach(() => {
	globalThis.fetch = fetchOriginal;
});

describe("errorTrackingSentryBrowserCreate", () => {
	it("posts a reported error and its causes to the path, and only errors", async () => {
		const sent = relayCatch();
		{
			await using errorTracking = errorTrackingSentryBrowserCreate({
				path: "/error-reports",
			});
			errorTracking.report(
				new Error("outer", { cause: new TypeError("inner") }),
			);
		}
		expect(sent.map(({ type, url }) => [type, url])).toEqual([
			["event", "/error-reports"],
		]);
		expect(sent[0]?.report.exception?.values?.map(({ type }) => type)).toEqual([
			"TypeError",
			"Error",
		]);
	});

	it("reports an error nothing caught, with the click before it named by tag and id", async () => {
		const sent = relayCatch();
		document.body.innerHTML =
			'<form id="create"><button aria-label="Remove Bob">Bob</button></form>';
		{
			await using _errorTracking = errorTrackingSentryBrowserCreate({
				path: "/error-reports",
			});
			document.querySelector("button")?.click();
			const error = new RangeError("boom");
			window.dispatchEvent(new ErrorEvent("error", { error }));
		}
		expect(
			sent.map(({ report }) => report.exception?.values?.[0]?.type),
		).toEqual(["RangeError"]);
		expect(
			sent[0]?.report.breadcrumbs
				?.filter(({ category }) => category === "ui.click")
				.map(({ message }) => message),
		).toEqual(["html > body > form#create > button"]);
	});

	it("posts the release the page was built from", async () => {
		const sent = relayCatch();
		{
			await using errorTracking = errorTrackingSentryBrowserCreate({
				path: "/error-reports",
				vendor: { release: "0f1e2d3c" },
			});
			errorTracking.report(new Error("boom"));
		}
		expect(sent.map(({ report }) => report.release)).toEqual(["0f1e2d3c"]);
	});

	it("throws on a vendor key other than release", () => {
		const options = {
			path: "/error-reports",
			vendor: { release: "a", sampleRate: 0 },
		};
		expect(() => errorTrackingSentryBrowserCreate(options)).toThrow(
			"vendor.sampleRate is not allowed",
		);
	});

	it("sends nothing after close", async () => {
		const sent = relayCatch();
		const errorTracking = errorTrackingSentryBrowserCreate({
			path: "/error-reports",
		});
		await errorTracking.close();
		errorTracking.report(new Error("late"));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(sent).toEqual([]);
	});
});
