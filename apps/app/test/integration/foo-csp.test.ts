import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cspNonce } from "./csp-nonce.ts";
import { integrationServerStart } from "./integration-server.ts";
import { integrationServerPageGet } from "./integration-server-page.ts";
import { integrationSignIn, type SignedIn } from "./integration-sign-in.ts";
import type { ProductionServer } from "./production-server.ts";

let server: ProductionServer;
let session: SignedIn;

beforeAll(async () => {
	server = await integrationServerStart();
	session = await integrationSignIn(server.url);
});

afterAll(async () => {
	await server?.stop();
});

const page = (path: string) =>
	integrationServerPageGet({ path, server, session });

describe("security headers on the production build's foo pages", () => {
	it("enforces the CSP on the foo list and detail pages, with the nonce on every script", async () => {
		const created = await fetch(new URL("/foos", server.url).href, {
			body: new URLSearchParams({ name: "Under a CSP" }),
			headers: { cookie: session.cookie, origin: server.url },
			method: "POST",
			redirect: "manual",
		});
		const detailPath = created.headers.get("location") ?? "";
		expect(detailPath).toMatch(/^\/foos\/foo_/);

		const nonces: string[] = [];
		for (const path of ["/foos", detailPath]) {
			const res = await page(path);
			expect(res.status).toBe(200);
			nonces.push(cspNonce(res, await res.text()));
		}
		expect(nonces[0]).not.toBe(nonces[1]);
	});
});
