import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { httpNotFoundHandle } from "./http-not-found-handle.ts";

const appThrowing = (error: unknown) => {
	const app = new Hono();
	app.notFound(httpNotFoundHandle);
	app.get("/foos/:fooId", () => {
		throw error;
	});
	return app;
};

describe("httpNotFoundHandle", () => {
	it("answers an unknown path with a JSON 404 NotFound", async () => {
		const res = await appThrowing(new Error()).request("/nope");

		expect(res.status).toBe(404);
		expect(res.headers.get("Content-Type")).toBe("application/problem+json");
		expect(await res.json()).toStrictEqual({
			code: "NotFound",
			status: 404,
			title: "Not Found",
			type: "about:blank",
		});
	});
});
