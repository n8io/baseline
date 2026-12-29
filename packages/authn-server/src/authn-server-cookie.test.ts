import { authnCookieKey, authnCookieNames } from "@n8io/baseline-authn/adapter";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
	authnServerCookieClear,
	authnServerCookieGet,
	authnServerCookieSet,
} from "./authn-server-cookie.ts";
import { authnServerTestFlowCookieExpect } from "./authn-server-test-flow-cookie-expect.ts";
import { authnServerTestSecret } from "./authn-server-test-helpers.ts";

const key = authnCookieKey(authnServerTestSecret);

const cookieNameIs = (name: string): name is keyof typeof authnCookieNames =>
	Object.hasOwn(authnCookieNames, name);

const appCreate = () => {
	const app = new Hono();
	app.get("/set-flow", async (c) => {
		await authnServerCookieSet({ c, key, name: "flow", value: "flow-value" });
		return c.body(null, 204);
	});
	app.get("/clear-refresh", (c) => {
		authnServerCookieClear(c, "refresh");
		return c.body(null, 204);
	});
	app.get("/get/:name", async (c) => {
		const name = c.req.param("name");
		if (!cookieNameIs(name)) return c.body(null, 404);
		return c.json({
			value: (await authnServerCookieGet({ c, key, name })) ?? null,
		});
	});
	return app;
};

const flowLine = async (app: Hono): Promise<string> =>
	(await app.request("/set-flow")).headers.getSetCookie()[0] ?? "";

const sealedOf = (line: string): string =>
	line.slice(line.indexOf("=") + 1, line.indexOf(";"));

describe("authn cookies on a Hono response", () => {
	it("sets nothing, and says so, when a browser would drop the cookie", async () => {
		const app = new Hono();
		app.get("/set", async (c) => {
			const value = "v".repeat(4_000);
			return c.json(
				await authnServerCookieSet({ c, key, name: "access", value }),
			);
		});
		const res = await app.request("/set");

		expect(await res.json()).toBe(false);
		expect(res.headers.getSetCookie()).toStrictEqual([]);
	});

	it("round-trips a value under its own name", async () => {
		const app = appCreate();
		const sealed = sealedOf(await flowLine(app));
		const res = await app.request("/get/flow", {
			headers: { Cookie: `${authnCookieNames.flow}=${sealed}` },
		});

		expect(await res.json()).toStrictEqual({ value: "flow-value" });
	});

	it("writes the cookie HttpOnly, Secure and SameSite=Lax at its own path", async () => {
		const line = await flowLine(appCreate());

		expect(line).toMatch(/^__Secure-authn-flow=/);
		authnServerTestFlowCookieExpect(line);
	});

	it("refuses a value sealed for another cookie name", async () => {
		const app = appCreate();
		const sealed = sealedOf(await flowLine(app));
		const res = await app.request("/get/refresh", {
			headers: { Cookie: `${authnCookieNames.refresh}=${sealed}` },
		});

		expect(await res.json()).toStrictEqual({ value: "invalid" });
	});

	it("answers undefined when the cookie is absent", async () => {
		const res = await appCreate().request("/get/access");

		expect(await res.json()).toStrictEqual({ value: null });
	});

	it("expires a cookie at its own path", async () => {
		const res = await appCreate().request("/clear-refresh");
		const line = res.headers.getSetCookie()[0] ?? "";

		expect(line).toMatch(/^__Secure-authn-refresh=;/);
		expect(line).toContain("Max-Age=0");
		expect(line).toContain("Path=/auth");
		expect(line).toContain("Secure");
	});
});
