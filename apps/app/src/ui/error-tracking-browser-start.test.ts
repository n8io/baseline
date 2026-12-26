import type { ErrorTracking } from "@n8io/baseline-error-tracking";
import { describe, expect, it } from "vitest";
import {
	errorTrackingBrowserStart,
	errorTrackingBrowserStartMetaName,
} from "./error-tracking-browser-start.ts";

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// A page that names `path` for error reports, as ErrorTrackingPathMeta writes it.
const pageWith = (path: string | null) =>
	({
		querySelector: (selector: string) =>
			selector === `meta[name="${errorTrackingBrowserStartMetaName}"]` && path
				? { getAttribute: (name: string) => (name === "content" ? path : null) }
				: null,
	}) as unknown as Pick<Document, "querySelector">;

const start = (path: string | null = "/error-reports") => {
	const reported: unknown[] = [];
	const paths: string[] = [];
	const loaded = Promise.withResolvers<void>();
	const target = new EventTarget();
	const tracking: ErrorTracking = {
		close: async () => undefined,
		report: (error) => {
			reported.push(error);
		},
		[Symbol.asyncDispose]: async () => undefined,
	};
	const onError = errorTrackingBrowserStart({
		open: async (options) => {
			paths.push(options.path);
			await loaded.promise;
			return tracking;
		},
		page: pageWith(path),
		target,
	});
	const dispatch = (type: string, fields: object) =>
		target.dispatchEvent(Object.assign(new Event(type), fields));
	return { dispatch, loaded, onError, paths, reported };
};

describe("errorTrackingBrowserStart", () => {
	it("opens the client with the page's path and reports what a route shows", async () => {
		const { loaded, onError, paths, reported } = start();
		loaded.resolve();
		await flush();
		const error = new TypeError("boom");
		onError(error);
		expect(paths).toEqual(["/error-reports"]);
		expect(reported).toEqual([error]);
	});

	it("reports, once the client is open, every error from before it was, in order", async () => {
		const { dispatch, loaded, onError, reported } = start();
		const errors = [new Error("1"), new Error("2"), new Error("3")];
		dispatch("error", { error: errors[0] });
		dispatch("unhandledrejection", { reason: errors[1] });
		onError(errors[2]);
		expect(reported).toEqual([]);
		loaded.resolve();
		await flush();
		expect(reported).toEqual(errors);
	});

	it("leaves uncaught errors to the client once it is open", async () => {
		const { dispatch, loaded, reported } = start();
		loaded.resolve();
		await flush();
		dispatch("error", { error: new Error("late") });
		dispatch("unhandledrejection", { reason: new Error("late") });
		expect(reported).toEqual([]);
	});

	it("keeps at most 20 errors while the client loads", async () => {
		const { dispatch, loaded, reported } = start();
		for (let n = 0; n < 30; n++) dispatch("error", { error: new Error() });
		loaded.resolve();
		await flush();
		expect(reported).toHaveLength(20);
	});

	it("leaves out what the Server reported and what holds no error", async () => {
		const { dispatch, loaded, onError, reported } = start();
		loaded.resolve();
		await flush();
		const fromLoader = new Error("Unexpected Server Error");
		Reflect.deleteProperty(fromLoader, "stack");
		onError(fromLoader);
		onError({ data: null, internal: false, status: 404, statusText: "" });
		dispatch("error", {});
		expect(reported).toEqual([]);
	});

	it("opens nothing on a page that names no path", async () => {
		const { dispatch, onError, paths, reported } = start(null);
		onError(new Error("boom"));
		dispatch("error", { error: new Error("boom") });
		await flush();
		expect(paths).toEqual([]);
		expect(reported).toEqual([]);
	});

	it("breaks nothing when the client cannot load", async () => {
		const onError = errorTrackingBrowserStart({
			open: async () => {
				throw new TypeError("no such file");
			},
			page: pageWith("/error-reports"),
			target: new EventTarget(),
		});
		await flush();
		expect(() => onError(new Error("boom"))).not.toThrow();
	});
});
