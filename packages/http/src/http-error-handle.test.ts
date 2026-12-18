import { context, TraceFlags, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { beforeEach, describe, expect, it } from "vitest";
import { httpErrorHandleCreate, httpNotFoundHandle } from "./index.ts";

// HTTPException types its status as Hono's contentful codes; these tests also throw 399 and 499, which it takes at run time.
const statusIs = (status: number): status is ContentfulStatusCode =>
	Number.isInteger(status);

const statusCodeRead = (status: number): ContentfulStatusCode => {
	if (!statusIs(status)) throw new TypeError(`Not a status: ${status}`);
	return status;
};

// A 500 InternalError answer, with the one error it logged.
const internalErrorLoggedExpect = async (res: Response): Promise<void> => {
	expect(res.status).toBe(500);
	expect(await res.json()).toMatchObject({ code: "InternalError" });
	expect(logged).toHaveLength(1);
};

const canary = "canary@example.com";

context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());

// What the HTTP instrumentation does for a traced request: the handler runs inside its span.
const requestSpanContext = {
	spanId: "b7ad6b7169203331",
	traceFlags: TraceFlags.SAMPLED,
	traceId: "0af7651916cd43dd8448eb211c80319c",
};

// What the handler logged at error level, as [fields, message].
let logged: [unknown, string | undefined][] = [];

beforeEach(() => {
	logged = [];
});

const httpErrorHandle = httpErrorHandleCreate({
	logger: {
		error: (fields: unknown, message?: string) => {
			logged.push([fields, message]);
		},
	},
});

class AuthnRequiredError extends Error {
	readonly httpStatus = 401;
	readonly type = "AuthnRequired";
}

const appThrowing = (error: unknown) => {
	const app = new Hono();
	app.onError(httpErrorHandle);
	app.notFound(httpNotFoundHandle);
	app.get("/foos/:fooId", () => {
		throw error;
	});
	return app;
};

describe("httpErrorHandle", () => {
	it("answers a thrown AuthnInvalid 401 with a Bearer invalid_token challenge (RFC 6750)", async () => {
		const error = Object.assign(new Error(canary), {
			httpStatus: 401,
			type: "AuthnInvalid",
		});
		const res = await appThrowing(error).request("/foos/foo_1");

		expect(res.headers.get("WWW-Authenticate")).toBe(
			'Bearer error="invalid_token"',
		);
	});

	it("answers any other thrown error 500 InternalError and logs it once", async () => {
		const error = new TypeError(canary);
		const res = await appThrowing(error).request("/foos/foo_1");
		const text = await res.text();

		expect(res.status).toBe(500);
		expect(res.headers.get("Content-Type")).toBe("application/problem+json");
		expect(JSON.parse(text)).toStrictEqual({
			code: "InternalError",
			status: 500,
			title: "Internal Server Error",
			type: "urn:baseline:problem:internal-error",
		});
		expect(text).not.toContain(canary);
		expect(logged).toStrictEqual([
			[
				{
					err: error,
					"http.response.status_code": 500,
					"http.route": "/foos/:fooId",
				},
				"Request failed; answered 500 InternalError",
			],
		]);
	});

	it("answers a thrown package error with its 4xx httpStatus and type, unlogged", async () => {
		const res = await appThrowing(new AuthnRequiredError(canary)).request(
			"/foos/foo_1",
		);

		expect(res.status).toBe(401);
		expect(res.headers.get("WWW-Authenticate")).toBe("Bearer");
		expect(res.headers.get("Content-Type")).toBe("application/problem+json");
		expect(await res.json()).toStrictEqual({
			code: "AuthnRequired",
			status: 401,
			title: "Unauthorized",
			type: "urn:baseline:problem:authn-required",
		});
		expect(logged).toStrictEqual([]);
	});

	it.each([
		["a 5xx httpStatus", { httpStatus: 503, type: "Unavailable" }],
		["a 3xx httpStatus", { httpStatus: 399, type: "Redirect" }],
		["a string httpStatus", { httpStatus: "401", type: "AuthnRequired" }],
		["no type", { httpStatus: 401 }],
	])("treats an error with %s as a 500", async (_, fields) => {
		const error = Object.assign(new Error(canary), fields);
		const res = await appThrowing(error).request("/foos/foo_1");

		await internalErrorLoggedExpect(res);
	});
});

describe("httpErrorHandle httpStatus bounds", () => {
	it.each([400, 499])(
		"answers a package error with httpStatus %i with that status, unlogged",
		async (httpStatus) => {
			const error = Object.assign(new Error(canary), {
				httpStatus,
				type: "Refused",
			});
			const res = await appThrowing(error).request("/foos/foo_1");

			expect(res.status).toBe(httpStatus);
			expect(await res.json()).toMatchObject({
				code: "Refused",
				status: httpStatus,
			});
			expect(logged).toStrictEqual([]);
		},
	);

	it.each([
		["null", null],
		["undefined", undefined],
		["a string", canary],
		["a number", 404],
	])("answers a thrown %s with a logged 500", async (_, thrown) => {
		// Hono hands its error handler only `Error`s, so a thrown non-Error is a direct call.
		const c = new Context(new Request("http://localhost/foos/foo_1"), {
			env: {},
			matchResult: [
				[
					[
						[
							() => undefined,
							{
								basePath: "/",
								handler: () => undefined,
								method: "GET",
								path: "/foos/:fooId",
							},
						],
						{},
					],
				],
				[],
			],
		});
		// Reflect.apply takes the thrown value as it is, where the handler's own type asks for an Error.
		const res: Response = await Reflect.apply(httpErrorHandle, undefined, [
			thrown,
			c,
		]);

		await internalErrorLoggedExpect(res);
	});
});

describe("httpErrorHandle with Hono's HTTPException", () => {
	it.each([
		{
			code: "ValidationFailed",
			status: 400,
			title: "Bad Request",
			type: "urn:baseline:problem:validation-failed",
		},
		{
			code: "PayloadTooLarge",
			status: 413,
			title: "Payload Too Large",
			type: "about:blank",
		},
		{
			code: "UnsupportedMediaType",
			status: 415,
			title: "Unsupported Media Type",
			type: "about:blank",
		},
		{
			code: "ImATeapot",
			status: 418,
			title: "I'm a Teapot",
			type: "about:blank",
		},
		{
			code: "ClientError",
			status: 499,
			title: "Unknown",
			type: "urn:baseline:problem:client-error",
		},
	] as const)(
		"answers a 4xx HTTPException $status with code $code, unlogged",
		async ({ code, status, title, type }) => {
			const res = await appThrowing(
				new HTTPException(statusCodeRead(status), { message: canary }),
			).request("/foos/foo_1");
			const text = await res.text();

			expect(res.status).toBe(status);
			expect(res.headers.get("Content-Type")).toBe("application/problem+json");
			expect(JSON.parse(text)).toStrictEqual({ code, status, title, type });
			expect(text).not.toContain(canary);
			expect(logged).toStrictEqual([]);
		},
	);

	it.each([399, 500])(
		"answers an HTTPException %i, outside 400 to 499, with a logged 500",
		async (status) => {
			const res = await appThrowing(
				new HTTPException(statusCodeRead(status)),
			).request("/foos/foo_1");

			expect(res.status).toBe(500);
			expect(await res.json()).toMatchObject({ code: "InternalError" });
			expect(logged).toHaveLength(1);
		},
	);

	it("answers a 5xx HTTPException with a logged 500", async () => {
		const res = await appThrowing(new HTTPException(503)).request(
			"/foos/foo_1",
		);

		await internalErrorLoggedExpect(res);
	});
});

describe("problem traceId", () => {
	const appTraced = (error: unknown) => {
		const app = new Hono();
		app.use((_c, next) =>
			context.with(
				trace.setSpan(
					context.active(),
					trace.wrapSpanContext(requestSpanContext),
				),
				next,
			),
		);
		app.onError(httpErrorHandle);
		app.notFound(httpNotFoundHandle);
		app.get("/foos/:fooId", () => {
			throw error;
		});
		return app;
	};

	it("carries the request's trace id on a 500, a 4xx and a 404", async () => {
		const app = appTraced(new TypeError(canary));
		const authn = appTraced(new AuthnRequiredError(canary));

		for (const res of [
			await app.request("/foos/foo_1"),
			await authn.request("/foos/foo_1"),
			await app.request("/bars"),
		]) {
			expect(await res.json()).toMatchObject({
				instance: `urn:baseline:trace:${requestSpanContext.traceId}`,
				traceId: requestSpanContext.traceId,
			});
		}
	});
});
