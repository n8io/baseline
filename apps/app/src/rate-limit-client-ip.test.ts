import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { rateLimitClientIp } from "./rate-limit-client-ip.ts";

// A request through the app, as the Node adapter hands it: the socket's address is `env.incoming`.
const ipOf = async ({
	headers,
	proxies,
	socket,
}: {
	headers?: Record<string, string>;
	proxies: number;
	socket?: string;
}): Promise<string> => {
	const app = new Hono().get("/", (c) => c.text(rateLimitClientIp(c, proxies)));
	const env =
		socket === undefined
			? {}
			: { incoming: { socket: { remoteAddress: socket } } };
	const res = await app.request("/", headers ? { headers } : {}, env);
	return res.text();
};

describe("rateLimitClientIp", () => {
	it("uses the socket's address and ignores X-Forwarded-For when no proxy is trusted", async () => {
		expect(
			await ipOf({
				headers: { "x-forwarded-for": "6.6.6.6" },
				proxies: 0,
				socket: "10.0.0.9",
			}),
		).toBe("10.0.0.9");
	});

	it("reads the entry the trusted proxy appended, not the ones the caller wrote", async () => {
		expect(
			await ipOf({
				headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.7" },
				proxies: 1,
				socket: "10.0.0.9",
			}),
		).toBe("203.0.113.7");
	});

	it("counts proxies from the right", async () => {
		expect(
			await ipOf({
				headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.1.1.1" },
				proxies: 2,
				socket: "10.0.0.9",
			}),
		).toBe("203.0.113.7");
	});

	it("falls back to the socket when fewer entries than proxies came through", async () => {
		expect(
			await ipOf({
				headers: { "x-forwarded-for": "6.6.6.6" },
				proxies: 2,
				socket: "10.0.0.9",
			}),
		).toBe("10.0.0.9");
		expect(await ipOf({ proxies: 1, socket: "10.0.0.9" })).toBe("10.0.0.9");
	});

	it("prefers the standard Forwarded header over X-Forwarded-For, counting from the right", async () => {
		expect(
			await ipOf({
				headers: {
					forwarded: 'for=6.6.6.6, for="[2001:db8::7]:4711";proto=https',
					"x-forwarded-for": "9.9.9.9",
				},
				proxies: 1,
				socket: "10.0.0.9",
			}),
		).toBe("2001:db8::7");
	});

	it("ignores Forwarded when no proxy is trusted, and falls back to X-Forwarded-For when it has no for", async () => {
		expect(
			await ipOf({
				headers: { forwarded: "for=6.6.6.6" },
				proxies: 0,
				socket: "10.0.0.9",
			}),
		).toBe("10.0.0.9");
		expect(
			await ipOf({
				headers: {
					forwarded: "proto=https",
					"x-forwarded-for": "6.6.6.6, 203.0.113.7",
				},
				proxies: 1,
				socket: "10.0.0.9",
			}),
		).toBe("203.0.113.7");
	});

	it("is unknown where there is no socket", async () => {
		expect(await ipOf({ proxies: 0 })).toBe("unknown");
	});
});
