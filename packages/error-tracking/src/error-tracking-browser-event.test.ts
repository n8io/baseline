import { describe, expect, it } from "vitest";
import { errorTrackingBrowserEventCreate } from "./error-tracking-browser-event.ts";

const canary = "canary@example.com";
const eventId = "0af7651916cd43dd8448eb211c80319c";
const debugId = "85314830-023f-4cf1-a267-535f4e37bb17";

const create = (event: unknown, userAgent: string | null = null) =>
	errorTrackingBrowserEventCreate({ event, userAgent });

const urlWith = (parts: {
	hash?: string;
	pathname?: string;
	search?: string;
}) => Object.assign(new URL("https://app.example"), parts).href;

const thrown = { type: "TypeError" };

// All a report keeps of an exception.
const exception = {
	values: [
		{
			mechanism: {
				handled: false,
				type: "auto.browser.global_handlers.onerror",
			},
			stacktrace: {
				frames: [
					{
						colno: 7,
						filename: "https://app.example/assets/root-Bx12.js",
						function: "Object.onClick",
						in_app: true,
						lineno: 3,
					},
				],
			},
			type: "TypeError",
		},
	],
};

// The breadcrumbs a report keeps of the ones the page sent.
const breadcrumbsKept = (breadcrumbs: unknown) =>
	create({ breadcrumbs, exception: { values: [thrown] } })?.breadcrumbs;

describe("errorTrackingBrowserEventCreate", () => {
	it("keeps the class, the frames, the page and the browser", () => {
		expect(
			create(
				{
					event_id: eventId,
					exception,
					request: { url: "https://app.example/lessons/lesson_01h?q=1" },
					timestamp: 1_700_000_000.5,
				},
				"Firefox/140",
			),
		).toEqual({
			breadcrumbs: [],
			event_id: eventId,
			exception,
			level: "error",
			platform: "javascript",
			request: {
				headers: { "User-Agent": "Firefox/140" },
				url: "https://app.example/lessons/:id",
			},
			timestamp: 1_700_000_000.5,
		});
	});

	it("drops every text a report may not carry, wherever the page put it", () => {
		const event = create({
			breadcrumbs: [
				{ category: "console", message: canary },
				{ category: "ui.input", message: canary },
				{ category: "ui.click", message: `button[title="${canary}"]` },
				{
					category: "navigation",
					data: { from: canary, to: urlWith({ search: canary }) },
				},
				{
					category: "fetch",
					data: {
						body: canary,
						method: canary,
						url: urlWith({ pathname: canary }),
					},
					message: canary,
				},
			],
			contexts: { react: { componentStack: canary } },
			debug_meta: { images: [{ code_file: "/a.js", debug_id: canary }] },
			environment: canary,
			event_id: canary,
			exception: {
				values: [
					{
						mechanism: { data: { message: canary }, type: canary },
						stacktrace: {
							frames: [
								{
									context_line: canary,
									filename: urlWith({ pathname: canary }),
									function: canary,
									lineno: canary,
									vars: { canary },
								},
							],
						},
						type: canary,
						value: canary,
					},
				],
			},
			extra: { canary },
			logentry: { message: canary },
			message: canary,
			request: {
				headers: { Referer: canary },
				url: urlWith({ hash: canary, pathname: "a" }),
			},
			tags: { canary },
			timestamp: canary,
			user: { email: canary, ip_address: "{{auto}}" },
		});

		expect(JSON.stringify(event)).not.toContain("canary");
		expect(JSON.stringify(event)).not.toContain("{{auto}}");
		expect(event?.exception?.values).toEqual([
			{
				mechanism: { handled: false, type: "generic" },
				stacktrace: {
					frames: [{ filename: "https://app.example/:id", in_app: false }],
				},
				type: "Error",
			},
		]);
		expect(event?.request).toEqual({ url: "https://app.example/a" });
	});

	it("keeps clicks, page changes and requests, in order", () => {
		const click = {
			category: "ui.click",
			message: 'form#create > button[type="submit"]',
			timestamp: 1,
		};
		const request = {
			method: "POST",
			status_code: 500,
			url: "/api/v1/lessons",
		};
		expect(
			breadcrumbsKept([
				click,
				{
					category: "navigation",
					data: { from: "/", to: "/lessons" },
					timestamp: 2,
				},
				{ category: "fetch", data: request, timestamp: 3, type: "http" },
				{ category: "xhr", data: request },
			]),
		).toEqual([
			click,
			{
				category: "navigation",
				data: { from: "/", to: "/lessons" },
				timestamp: 2,
				type: "navigation",
			},
			{ category: "fetch", data: request, timestamp: 3, type: "http" },
			{ category: "xhr", data: request, type: "http" },
		]);
	});

	it("keeps the last 50 breadcrumbs", () => {
		const kept = breadcrumbsKept(
			Array.from({ length: 60 }, (_, timestamp) => ({
				category: "navigation",
				timestamp,
			})),
		);
		expect(kept).toHaveLength(50);
		expect(kept?.at(-1)?.timestamp).toBe(59);
	});

	it("keeps which source map each file belongs to", () => {
		const file = "https://app.example/assets/root-Bx12.js";
		expect(
			create({
				debug_meta: {
					images: [
						{ code_file: file, debug_id: debugId, type: "sourcemap" },
						{ debug_id: debugId },
					],
				},
				exception: { values: [thrown] },
			})?.debug_meta,
		).toEqual({
			images: [{ code_file: file, debug_id: debugId, type: "sourcemap" }],
		});
	});

	const releaseKept = (release: unknown) =>
		create({ exception: { values: [thrown] }, release })?.release;

	it.each([
		"0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c",
		"1.2.3+build_4-rc.1",
		"a".repeat(200),
	])("keeps the release %s", (release) => {
		expect(releaseKept(release)).toBe(release);
	});

	it.each([canary, "app@1.2.3", "a/b", "a".repeat(201), ".", "..", "", 1])(
		"drops the release %o",
		(release) => {
			expect(releaseKept(release)).toBeUndefined();
		},
	);

	it("cuts a long browser name", () => {
		const report = create({ exception: { values: [thrown] } }, "x".repeat(999));
		expect(report?.request?.headers?.["User-Agent"]).toHaveLength(300);
	});

	it.each([
		undefined,
		null,
		"text",
		[],
		{},
		{ exception: null },
		{ exception: { values: "text" } },
		{ exception: { values: [] } },
		{ message: canary },
	])("makes no report of %o", (event) => {
		expect(create(event)).toBeUndefined();
	});

	it.each([
		["before", (value: string) => `${canary} ${value}`],
		["after", (value: string) => `${value} ${canary}`],
	])("drops a value that holds a private one %s a valid one", (_, mix) => {
		const event = create({
			breadcrumbs: [
				{ category: mix("fetch"), data: { method: "GET" } },
				{ category: "fetch", data: { method: mix("GET") } },
				{ category: "ui.click", message: mix("form > button") },
			],
			debug_meta: {
				images: [{ code_file: "/assets/a.js", debug_id: mix(debugId) }],
			},
			event_id: mix(eventId),
			exception: {
				values: [{ mechanism: { type: mix("a") }, type: mix("E") }],
			},
		});
		expect(JSON.stringify(event)).not.toContain(canary);
		expect(event?.breadcrumbs).toHaveLength(1);
	});

	it("says whether the page handled the exception", () => {
		const handledOf = (handled: unknown) =>
			create({ exception: { values: [{ mechanism: { handled } }] } })?.exception
				?.values?.[0]?.mechanism?.handled;
		expect(handledOf(true)).toBe(true);
		expect(handledOf(false)).toBe(false);
		expect(handledOf("yes")).toBe(false);
	});
});
