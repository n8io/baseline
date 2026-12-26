import { describe, expect, it } from "vitest";
import { integrationSuite } from "./integration-suite.ts";
import {
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

const suite = integrationSuite();

const formPost = (path: string, headers: Record<string, string>) =>
	fetch(`${suite.server().url}${path}`, {
		body: new URLSearchParams({ who: "dev-admin" }),
		headers: { cookie: suite.session().cookie, ...headers },
		method: "POST",
		redirect: "manual",
	});

const crossSite = {
	origin: "https://evil.example",
	"sec-fetch-site": "cross-site",
};

// Uses only routes every project has; foo-ssr.test.ts covers a foo page action.
describe("cross-site requests to cookie routes on the production build", () => {
	it("answers a cross-site sign-out with a 403 problem and keeps the cookies", async () => {
		const res = await formPost("/auth/sign-out", crossSite);

		expect(res.status).toBe(403);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await res.json()).toEqual({
			code: "Forbidden",
			status: 403,
			title: "Forbidden",
			type: "about:blank",
		});
		expect(res.headers.get("set-cookie")).toBeNull();
	});

	// piece-start: ui
	it("refuses a cross-site post to a page or a React Router data request", async () => {
		for (const path of ["/no-such-page", "/no-such-page.data"]) {
			const res = await formPost(path, crossSite);
			expect(res.status).toBe(403);
			expect(res.headers.get("content-type")).toBe("application/problem+json");
		}
	});

	it("passes a same-origin page post and data request through to React Router", async () => {
		for (const path of ["/no-such-page", "/no-such-page.data"]) {
			const res = await formPost(path, { "sec-fetch-site": "same-origin" });
			expect(res.status).not.toBe(403);
			await res.body?.cancel();
		}
	});

	it(
		"passes a page post through to React Router behind a proxy that ends TLS",
		async () => {
			// The browser is at https://app.example; the proxy reaches the Server on plain http.
			const origin = "https://app.example";
			await using server = await productionServerStart({
				databaseUrl: "memory://",
				env: { APP_URL: origin },
			});
			for (const path of ["/no-such-page", "/no-such-page.data"]) {
				const post = (url: string, headers: Record<string, string>) =>
					fetch(new URL(path, url), {
						body: new URLSearchParams({ name: "a" }),
						headers: { ...headers, "sec-fetch-site": "same-origin" },
						method: "POST",
						redirect: "manual",
					});
				const direct = await post(suite.server().url, {
					origin: suite.server().url,
				});
				const proxied = await post(server.url, { origin });
				await direct.body?.cancel();
				await proxied.body?.cancel();
				expect(direct.status).not.toBe(400);
				expect(proxied.status).toBe(direct.status);
			}
		},
		productionServerBootMs * 2,
	);
	// piece-end: ui

	it("ignores x-forwarded-proto: the origin must match APP_URL", async () => {
		const res = await formPost("/auth/sign-in", {
			origin: suite.server().url.replace("http:", "https:"),
			"x-forwarded-proto": "https",
		});

		expect(res.status).toBe(403);
	});

	it("signs out from the same origin", async () => {
		const res = await formPost("/auth/sign-out", {
			origin: suite.server().url,
		});

		expect(res.status).toBe(302);
		expect(res.headers.getSetCookie().join("\n")).toContain("__Host-authn=;");
	});
});
