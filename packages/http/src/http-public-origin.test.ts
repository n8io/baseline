import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { httpPublicOriginCreate } from "./index.ts";

const origin = "https://app.example";

const appCreate = () => {
	const app = new Hono();
	app.use(httpPublicOriginCreate({ origin }));
	app.all("*", async (c) =>
		c.json({
			body: await c.req.raw.text(),
			cookie: c.req.raw.headers.get("cookie"),
			method: c.req.raw.method,
			url: c.req.raw.url,
		}),
	);
	return app;
};

describe("httpPublicOriginCreate", () => {
	it("gives later handlers the request on the public origin, otherwise unchanged", async () => {
		const res = await appCreate().request("http://10.0.0.5:3000/foos?page=2", {
			body: "name=a",
			headers: { cookie: "a=b" },
			method: "POST",
		});

		expect(await res.json()).toStrictEqual({
			body: "name=a",
			cookie: "a=b",
			method: "POST",
			url: "https://app.example/foos?page=2",
		});
	});

	it("does the same for a request without a body", async () => {
		const res = await appCreate().request("http://10.0.0.5:3000/foos");

		expect(await res.json()).toMatchObject({
			method: "GET",
			url: "https://app.example/foos",
		});
	});

	it("never takes a host from the path or a forwarded header", async () => {
		const res = await appCreate().request(
			"http://10.0.0.5:3000//evil.example/a",
			{
				headers: {
					"x-forwarded-host": "evil.example",
					"x-forwarded-proto": "http",
				},
			},
		);

		expect(await res.json()).toMatchObject({
			url: "https://app.example//evil.example/a",
		});
	});

	it("hands on the very request when it is already on the public origin", async () => {
		const request = new Request(new URL("/foos", origin));
		const seen: Request[] = [];
		const app = new Hono();
		app.use(httpPublicOriginCreate({ origin }));
		app.get("/foos", (c) => {
			seen.push(c.req.raw);
			return c.body(null, 204);
		});
		await app.request(request);

		expect(seen[0]).toBe(request);
	});

	it("aborts with the request it replaced", async () => {
		const controller = new AbortController();
		let aborted = false;
		const app = new Hono();
		app.use(httpPublicOriginCreate({ origin }));
		app.get("/foos", (c) => {
			controller.abort();
			aborted = c.req.raw.signal.aborted;
			return c.body(null, 204);
		});
		await app.request("http://10.0.0.5:3000/foos", {
			signal: controller.signal,
		});

		expect(aborted).toBe(true);
	});

	it.each(["app.example", "https://app.example/", "ftp://app.example"])(
		"throws on the origin %s",
		(value) => {
			expect(() => httpPublicOriginCreate({ origin: value })).toThrow(
				/^httpPublicOriginCreate: origin must be an http\(s\) origin/,
			);
		},
	);
});
