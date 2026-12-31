import { loggerCreate, loggerErrorListen } from "@n8io/baseline-logger";
import { context, TraceFlags, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { errorTrackingSentryCreate } from "./error-tracking-sentry.ts";

context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());

const canary = "canary@example.com";
const dsn = "https://public@o1.ingest.sentry.io/1";

type SentEvent = {
	contexts?: {
		runtime?: unknown;
		trace?: { span_id?: string; trace_id?: string };
	};
	environment?: string;
	dist?: string;
	event_id?: string;
	level?: string;
	platform?: string;
	sdk?: unknown;
	timestamp?: number;
	exception?: {
		values?: {
			mechanism?: unknown;
			type?: string;
			value?: string;
			stacktrace?: { frames?: { function?: string }[] };
		}[];
	};
	release?: string;
	tags?: Record<string, string>;
};

type LogCall = [fields: unknown, message?: string];

// A hand-written recording double for the logger's warn.
const warnRecord = () => {
	const calls: LogCall[] = [];
	const out = {
		calls,
		logger: {
			warn: (...args: LogCall) => {
				calls.push(args);
			},
		},
	};
	return out;
};

type SentryOptions = Parameters<typeof errorTrackingSentryCreate>[0];

// Reports one error through a tracker that is closed (and so flushed) when this resolves.
const boomReport = async (
	extra: Partial<SentryOptions> = {},
): Promise<void> => {
	await using errorTracking = errorTrackingSentryCreate({
		dsn,
		environment: "test",
		...extra,
	});

	errorTracking.report(new Error("boom"));
};

// Reports two errors 20 ms apart, as a rate limit set by the first answer would hold the second.
const twiceReport = async (
	extra: Partial<SentryOptions> = {},
): Promise<void> => {
	await using errorTracking = errorTrackingSentryCreate({
		dsn,
		environment: "test",
		...extra,
	});

	errorTracking.report(new Error("first"));
	await new Promise((resolve) => setTimeout(resolve, 20));
	errorTracking.report(new Error("second"));
};

const fetchOriginal = globalThis.fetch;

// Stands in for Sentry's ingestion: keeps each envelope, and answers with `status`.
const requestsCatch = (
	status = 200,
	answer: { body?: string | null; headers?: Record<string, string> } = {},
) => {
	const requests: {
		method: string | undefined;
		url: string;
		header: { trace?: { trace_id?: string } };
		event: SentEvent;
	}[] = [];
	globalThis.fetch = async (url, init) => {
		const [header, , event] = String(init?.body).split("\n");
		const sent: SentEvent = JSON.parse(event ?? "{}");
		requests.push({
			event: sent,
			header: JSON.parse(header ?? "{}"),
			method: init?.method,
			url: String(url),
		});
		return new Response(answer.body === undefined ? "{}" : answer.body, {
			...(answer.headers === undefined ? {} : { headers: answer.headers }),
			status,
		});
	};
	return requests;
};

afterEach(() => {
	globalThis.fetch = fetchOriginal;
});

describe("errorTrackingSentryCreate", () => {
	it("posts the report to the DSN's project with the class names, stacks and causes", async () => {
		const requests = requestsCatch();
		const error = new Error("boom", { cause: new TypeError("inner") });
		{
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
			});

			errorTracking.report(error);
		}

		expect(requests.map((r) => new URL(r.url).pathname)).toEqual([
			"/api/1/envelope/",
		]);
		const event: SentEvent = requests[0]?.event ?? {};
		expect(event.environment).toBe("test");
		expect(event.exception?.values?.map((v) => v.type)).toEqual([
			"TypeError",
			"Error",
		]);
		expect(
			event.exception?.values?.[1]?.stacktrace?.frames?.length,
		).toBeGreaterThan(0);
		expect(Object.keys(error)).toEqual([]);
	});

	it("never sends message text, even in a name or a frame-shaped message line", async () => {
		const requests = requestsCatch();
		{
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
			});
			const named = new Error(`failed for ${canary}`);
			named.name = `Name ${canary}`;

			errorTracking.report(named);
			errorTracking.report(new Error(`one\n    at fake (${canary}.js:1:1)`));
			errorTracking.report(
				new Error("outer", { cause: new TypeError(`bad input ${canary}`) }),
			);
			errorTracking.report(`thrown ${canary}`);
			errorTracking.report({ email: canary });
			errorTracking.report(new AggregateError([new Error(canary)], canary));
		}

		expect(requests).toHaveLength(6);
		expect(JSON.stringify(requests)).not.toContain(canary);
		expect(
			requests.map((r) => r.event.exception?.values?.at(-1)?.type),
		).toEqual([
			"Error",
			"Error",
			"Error",
			"string",
			"object",
			"AggregateError",
		]);
		expect(JSON.stringify(requests)).not.toMatch(/server_name|"os"|"device"/);
	});

	it("titles the report with the log's message, not the error's", async () => {
		const requests = requestsCatch();
		{
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
			});

			errorTracking.report(new Error(canary), "Store failed; serving without");
		}

		expect(requests[0]?.event.exception?.values?.at(-1)).toMatchObject({
			type: "Error",
			value: "Store failed; serving without",
		});
		expect(JSON.stringify(requests)).not.toContain(canary);
	});

	it("tags the error's code and constraint", async () => {
		const requests = requestsCatch();
		{
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
			});

			errorTracking.report(
				Object.assign(new Error("duplicate key"), {
					code: "23505",
					constraint: "foo_name_key",
				}),
			);
		}

		expect(requests[0]?.event.tags).toMatchObject({
			"error.code": "23505",
			"error.constraint": "foo_name_key",
		});
	});

	it("links the report to the active trace", async () => {
		const requests = requestsCatch();
		const spanContext = {
			spanId: "b7ad6b7169203331",
			traceFlags: TraceFlags.SAMPLED,
			traceId: "0af7651916cd43dd8448eb211c80319c",
		};

		{
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
			});
			context.with(
				trace.setSpan(context.active(), trace.wrapSpanContext(spanContext)),
				() => errorTracking.report(new Error("boom")),
			);
		}

		expect(requests[0]?.event.contexts?.trace).toMatchObject({
			span_id: spanContext.spanId,
			trace_id: spanContext.traceId,
		});
		expect(requests[0]?.header.trace?.trace_id).toBe(spanContext.traceId);
		expect(requests[0]?.event.tags?.["trace_id"]).toBe(spanContext.traceId);
	});

	it("passes vendor.release through", async () => {
		const requests = requestsCatch();
		await boomReport({ vendor: { release: "app@1.2.3" } });

		expect(requests[0]?.event.release).toBe("app@1.2.3");
	});

	it("warns when Sentry refuses a report", async () => {
		requestsCatch(429);
		const warn = warnRecord();
		await boomReport({ logger: warn.logger });

		expect(warn.calls).toEqual([
			[
				{ "http.response.status_code": 429 },
				"Sentry refused an error report; it is dropped",
			],
		]);
	});

	it("await using sends the reports in flight when its block ends", async () => {
		const requests = requestsCatch();

		await (async () => {
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
			});
			errorTracking.report(new Error("boom"));
		})();

		expect(requests).toHaveLength(1);
	});

	it("sends nothing after close", async () => {
		const requests = requestsCatch();
		const errorTracking = errorTrackingSentryCreate({
			dsn,
			environment: "test",
		});

		await errorTracking.close();
		errorTracking.report(new Error("late"));
		await new Promise((resolve) => setTimeout(resolve, 10));

		expect(requests).toEqual([]);
	});

	// Waits out the real 2 s close timeout: the bound this test checks, inside the default 5 s.
	it("gives up at close when a send never finishes, and warns", async () => {
		globalThis.fetch = () => new Promise<Response>(() => undefined);
		const warn = warnRecord();
		const errorTracking = errorTrackingSentryCreate({
			dsn,
			environment: "test",
			logger: warn.logger,
		});

		errorTracking.report(new Error("stuck"));
		await errorTracking.close();

		expect(warn.calls).toEqual([
			["Error reports still unsent at close; they are dropped"],
		]);
	});

	it.each(["https://example.com", "garbage"])(
		"refuses dsn %j, which is not a Sentry DSN",
		(bad) => {
			expect(() =>
				errorTrackingSentryCreate({ dsn: bad, environment: "test" }),
			).toThrow(/^errorTrackingSentryCreate: dsn is not a Sentry DSN$/);
		},
	);

	it.each(["beforeSend", "dsn", "integrations", "transport", "debug"])(
		"refuses vendor.%s",
		(key) => {
			expect(() =>
				errorTrackingSentryCreate({
					dsn,
					environment: "test",
					vendor: Object.fromEntries([[key, true]]),
				}),
			).toThrow(
				new RegExp(
					`^errorTrackingSentryCreate: vendor\\.${key} is not allowed`,
				),
			);
		},
	);

	it("takes a null vendor as left out", async () => {
		const requests = requestsCatch();
		await boomReport({ vendor: null });

		expect(requests).toHaveLength(1);
	});

	it("posts with the POST method", async () => {
		const requests = requestsCatch();
		await boomReport();

		expect(requests.map((r) => r.method)).toEqual(["POST"]);
	});

	it("sends an error report with only the allowed fields, marked handled on the outermost error", async () => {
		const requests = requestsCatch();
		{
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
				vendor: { dist: "7", release: "app@1.2.3" },
			});

			errorTracking.report(new Error("boom", { cause: new TypeError("in") }));
		}

		const event: SentEvent = requests[0]?.event ?? {};
		expect(Object.keys(event).sort()).toEqual([
			"contexts",
			"dist",
			"environment",
			"event_id",
			"exception",
			"level",
			"platform",
			"release",
			"sdk",
			"tags",
			"timestamp",
		]);
		expect(event.level).toBe("error");
		expect(event.platform).toBe("node");
		expect(event.dist).toBe("7");
		expect(event.event_id).toMatch(/^[0-9a-f]{32}$/);
		expect(typeof event.timestamp).toBe("number");
		expect(event.sdk).toBeDefined();
		expect(Object.keys(event.contexts ?? {}).sort()).toEqual([
			"runtime",
			"trace",
		]);
		expect(event.contexts?.runtime).toEqual({
			name: "node",
			version: process.version,
		});
		expect(event.exception?.values?.map((v) => v.mechanism)).toEqual([
			undefined,
			{ handled: true, type: "generic" },
		]);
	});

	it("tags no code or constraint when the error has none", async () => {
		const requests = requestsCatch();
		await boomReport();

		expect(requests[0]?.event.tags ?? {}).toEqual({});
	});

	it("takes vendor.sampleRate: a rate of 0 sends nothing", async () => {
		const requests = requestsCatch();
		await boomReport({ vendor: { sampleRate: 0 } });

		expect(requests).toEqual([]);
	});

	it("names the keys vendor takes when it refuses one", () => {
		expect(() =>
			errorTrackingSentryCreate({
				dsn,
				environment: "test",
				vendor: Object.fromEntries([["debug", true]]),
			}),
		).toThrow(
			"errorTrackingSentryCreate: vendor.debug is not allowed: only dist, release, sampleRate reach Sentry",
		);
	});

	it.each([
		["x-sentry-rate-limits", "60:error"],
		["retry-after", "60"],
	])(
		"stops sending while Sentry's %s header says to wait",
		async (header, value) => {
			const requests = requestsCatch(200, { headers: { [header]: value } });
			await twiceReport();

			expect(requests).toHaveLength(1);
		},
	);

	it("does not warn when Sentry answers ok, with a body or without", async () => {
		const warn = warnRecord();
		for (const body of ["{}", null]) {
			requestsCatch(body === null ? 204 : 200, { body });
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
				logger: warn.logger,
			});

			errorTracking.report(new Error("boom"));
		}

		expect(warn.calls).toEqual([]);
	});

	it("warns and drops a report it cannot build, without throwing", async () => {
		const requests = requestsCatch();
		const warn = warnRecord();
		const hostile = Object.defineProperty(new Error("boom"), "code", {
			get: () => {
				throw new Error("getter");
			},
		});
		{
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
				logger: warn.logger,
			});

			expect(() => errorTracking.report(hostile)).not.toThrow();
		}

		expect(requests).toEqual([]);
		expect(warn.calls).toEqual([
			[
				{ err: expect.any(Error) },
				"Error report could not be sent; it is dropped",
			],
		]);
	});

	it("marks a lone error handled", async () => {
		const requests = requestsCatch();
		await boomReport();

		expect(requests[0]?.event.exception?.values?.[0]?.mechanism).toEqual({
			handled: true,
			type: "generic",
		});
	});

	it("stops sending after Sentry answers 429 with no body", async () => {
		const requests = requestsCatch(429, { body: null });
		await twiceReport({ logger: warnRecord().logger });

		expect(requests).toHaveLength(1);
	});

	it("tags the entry point it was created for", async () => {
		const requests = requestsCatch();
		await boomReport({ entryPoint: "worker" });

		expect(requests[0]?.event.tags).toEqual({ entry_point: "worker" });
	});

	it("tags the queue name of the logged error it reports", async () => {
		const requests = requestsCatch();
		const { write } = process.stdout;
		process.stdout.write = () => true;
		onTestFinished(() => {
			process.stdout.write = write;
		});
		{
			await using errorTracking = errorTrackingSentryCreate({
				dsn,
				environment: "test",
			});
			onTestFinished(
				loggerErrorListen((error, message) =>
					errorTracking.report(error, message),
				),
			);

			loggerCreate({ level: "error" }).error(
				{ err: new Error("boom"), queue: "invoices", userId: canary },
				"Job failed; will retry",
			);
		}

		expect(requests[0]?.event.tags).toEqual({ queue: "invoices" });
	});
});
