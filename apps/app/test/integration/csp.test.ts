import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cspNonce } from "./csp-nonce.ts";
import { integrationDatabaseCreate } from "./integration-database.ts";
import { integrationSignIn } from "./integration-sign-in.ts";
import {
	type ProductionServer,
	productionServerStart,
} from "./production-server.ts";

let server: ProductionServer;
let drop: () => Promise<void>;

beforeAll(async () => {
	const database = await integrationDatabaseCreate();
	drop = database.drop;
	server = await productionServerStart({
		databaseUrl: database.databaseUrl,
	});
});

afterAll(async () => {
	await server?.stop();
	await drop?.();
});

// Uses only pages and paths every project has; foo-csp.test.ts covers the foo pages.
describe("security headers on the production build", () => {
	// piece-start: ui
	it("enforces the CSP on a rendered page, with a new nonce on every script each time", async () => {
		const session = await integrationSignIn(server.url);
		const nonces: string[] = [];
		for (let i = 0; i < 2; i += 1) {
			const res = await fetch(new URL("/no-such-page", server.url).href, {
				headers: { cookie: session.cookie },
			});
			expect(res.status).toBe(404);
			expect(res.headers.get("strict-transport-security")).toContain(
				"max-age=",
			);
			nonces.push(cspNonce(res, await res.text()));
		}
		expect(nonces[0]).not.toBe(nonces[1]);
	});
	// piece-end: ui

	it("serves the sign-in page under the CSP with no inline styles", async () => {
		const res = await fetch(new URL("/auth/sign-in", server.url).href);

		expect(res.headers.get("content-security-policy")).toContain(
			"default-src 'self'",
		);
		expect(res.headers.get("content-security-policy")).toContain(
			"connect-src 'self';",
		);
		expect(await res.text()).not.toContain("style=");
	});

	it("answers a body over 5 MB on a page route with a 413 problem", async () => {
		const res = await fetch(new URL("/auth/sign-in", server.url).href, {
			body: "x".repeat(5 * 1024 * 1024 + 1),
			headers: { "content-type": "text/plain" },
			method: "POST",
		});

		expect(res.status).toBe(413);
		expect(await res.json()).toMatchObject({
			code: "PayloadTooLarge",
			status: 413,
		});
	});

	it("sends upgrade-insecure-requests and a deny-all Permissions-Policy on a page", async () => {
		const res = await fetch(new URL("/auth/sign-in", server.url).href);
		const csp = res.headers.get("content-security-policy");

		expect(csp).toContain("upgrade-insecure-requests");
		expect(res.headers.get("permissions-policy")).toBe(
			"camera=(), geolocation=(), microphone=(), payment=(), usb=()",
		);
	});

	it("answers a body over 1 MB on the API with a 413 problem", async () => {
		const res = await fetch(
			new URL("/api/v1/no-such-resource", server.url).href,
			{
				body: JSON.stringify({ name: "x".repeat(2 * 1024 * 1024) }),
				headers: { "content-type": "application/json" },
				method: "POST",
			},
		);

		expect(res.status).toBe(413);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await res.json()).toMatchObject({
			code: "PayloadTooLarge",
			status: 413,
		});
	});
});
