import type { MiddlewareHandler } from "hono";
import { describe, expect, it } from "vitest";
import {
	errorTrackingRelayRoutesCreate,
	errorTrackingRelayRoutesGet,
} from "./error-tracking-relay-routes.ts";

const rateLimitNone: MiddlewareHandler = (_, next) => next();

const routesCreate = (rateLimit = rateLimitNone) => {
	const bodies: string[] = [];
	const router = errorTrackingRelayRoutesCreate({
		rateLimit,
		relay: async (request) => {
			bodies.push(await request.text());
			return new Response(null, { headers: { "retry-after": "9" } });
		},
	});
	return {
		bodies,
		post: (body: string) => router.request("/", { body, method: "POST" }),
	};
};

describe("errorTrackingRelayRoutesCreate", () => {
	it("hands a posted report to the relay and answers what it answers", async () => {
		const { bodies, post } = routesCreate();
		const response = await post("a report");
		expect(response.status).toBe(200);
		expect(response.headers.get("retry-after")).toBe("9");
		expect(bodies).toEqual(["a report"]);
	});

	it("hands on nothing past the rate limit", async () => {
		const { bodies, post } = routesCreate(async (c) => c.body(null, 429));
		expect((await post("a report")).status).toBe(429);
		expect(bodies).toEqual([]);
	});

	it("refuses a report over 256 KB", async () => {
		const { bodies, post } = routesCreate();
		expect((await post("x".repeat(256 * 1024))).status).toBe(200);
		expect((await post("x".repeat(256 * 1024 + 1))).status).toBe(413);
		expect(bodies).toHaveLength(1);
	});
});

describe("errorTrackingRelayRoutesGet", () => {
	it("gives the page the path of a route under the API's rate limit", async () => {
		const { client, route } = errorTrackingRelayRoutesGet({
			path: "/error-reports",
			relay: async () => new Response(null),
		});
		expect(client).toEqual({ path: "/error-reports" });
		expect(route?.path).toBe("/error-reports");
		const router = route?.routerCreate({
			api: async (c) => c.body(null, 429),
			auth: rateLimitNone,
		});
		const response = await router?.request("/", { method: "POST" });
		expect(response?.status).toBe(429);
	});

	it("gives no client and no route without a relay", () => {
		expect(errorTrackingRelayRoutesGet(null)).toEqual({ client: null });
	});
});
