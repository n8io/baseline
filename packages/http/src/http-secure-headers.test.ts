import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { httpErrorHandleCreate, httpSecureHeadersCreate } from "./index.ts";

const appCreate = () => {
	const app = new Hono();
	app.use(httpSecureHeadersCreate());
	app.onError(httpErrorHandleCreate({ logger: { error: () => undefined } }));
	app.get("/", (c) => c.text(c.get("secureHeadersNonce") ?? "no nonce"));
	app.get("/boom", () => {
		throw new Error("boom");
	});
	return app;
};

const csp = (nonce: string) =>
	`base-uri 'self'; connect-src 'self'; default-src 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'nonce-${nonce}'; upgrade-insecure-requests`;

describe("httpSecureHeadersCreate", () => {
	it("enforces a CSP whose script-src carries the request's nonce", async () => {
		const res = await appCreate().request("/");
		const nonce = await res.text();

		expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
		expect(res.headers.get("Content-Security-Policy")).toBe(csp(nonce));
	});

	it("allows the origins it is given in connect-src, and nothing else", async () => {
		const app = new Hono();
		app.use(
			httpSecureHeadersCreate({
				connectSrc: ["https://api.example.com", "https://stream.example.com"],
			}),
		);
		app.get("/", (c) => c.text("ok"));
		const res = await app.request("/");

		expect(res.headers.get("Content-Security-Policy")).toContain(
			"connect-src 'self' https://api.example.com https://stream.example.com; default-src 'self'",
		);
	});

	it("adds an img-src, style-src and worker-src only when it is given sources for them", async () => {
		const given = new Hono();
		given.use(
			httpSecureHeadersCreate({
				imgSrc: ["https://avatars.example.com", "data:"],
				styleSrc: ["'unsafe-inline'"],
				workerSrc: ["blob:"],
			}),
		);
		given.get("/", (c) => c.text("ok"));
		const policy =
			(await given.request("/")).headers.get("Content-Security-Policy") ?? "";
		const plain =
			(await appCreate().request("/")).headers.get("Content-Security-Policy") ??
			"";

		expect(policy).toContain(
			"img-src 'self' https://avatars.example.com data:",
		);
		expect(policy).toContain("style-src 'self' 'unsafe-inline'");
		expect(policy).toContain("worker-src 'self' blob:");
		expect(plain).not.toMatch(/img-src|style-src|worker-src/);
	});

	it("adds the script sources it is given after the nonce, and nothing else", async () => {
		const app = new Hono();
		app.use(
			httpSecureHeadersCreate({
				scriptSrc: ["'wasm-unsafe-eval'", "https://cdn.example.com"],
			}),
		);
		app.get("/", (c) => c.text(c.get("secureHeadersNonce") ?? "no nonce"));
		const res = await app.request("/");
		const nonce = await res.text();

		expect(res.headers.get("Content-Security-Policy")).toBe(
			csp(nonce).replace(
				`'nonce-${nonce}'`,
				`'nonce-${nonce}' 'wasm-unsafe-eval' https://cdn.example.com`,
			),
		);
	});

	it("keeps Hono's other secure headers", async () => {
		const res = await appCreate().request("/");

		expect(res.headers.get("Strict-Transport-Security")).toBe(
			"max-age=15552000; includeSubDomains",
		);
		expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
	});

	it("upgrades insecure requests", async () => {
		const csp = (await appCreate().request("/")).headers.get(
			"Content-Security-Policy",
		);

		expect(csp).toContain("upgrade-insecure-requests");
	});

	it("denies the camera, microphone, geolocation, payment and USB", async () => {
		const res = await appCreate().request("/");

		expect(res.headers.get("Permissions-Policy")).toBe(
			"camera=(), geolocation=(), microphone=(), payment=(), usb=()",
		);
	});

	it("allows a browser feature only for the origins it is given, and keeps the others denied", async () => {
		const app = new Hono();
		app.use(
			httpSecureHeadersCreate({
				permissionsPolicy: {
					camera: ["self"],
					payment: ["self", "https://pay.example.com"],
				},
			}),
		);
		app.get("/", (c) => c.text("ok"));

		expect((await app.request("/")).headers.get("Permissions-Policy")).toBe(
			'camera=(self), geolocation=(), microphone=(), payment=(self "https://pay.example.com"), usb=()',
		);
	});

	it("gives every request a new nonce", async () => {
		const app = appCreate();
		const first = await (await app.request("/")).text();
		const second = await (await app.request("/")).text();

		expect(first).not.toBe(second);
	});

	it("sets the headers on an error response too", async () => {
		const res = await appCreate().request("/boom");

		expect(res.status).toBe(500);
		expect(res.headers.get("Content-Security-Policy")).toMatch(
			/^base-uri 'self'; .*script-src 'self' 'nonce-/,
		);
	});
});
