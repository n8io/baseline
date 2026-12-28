import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
	rateLimitClientIp,
	rateLimitKeyAddress,
} from "./rate-limit-client-ip.ts";

// A request through the app, as the Node adapter hands it: the socket's address is `env.incoming`.
const ipOf = async ({
	header,
	headers,
	proxies,
	socket,
}: {
	header?: "forwarded" | "x-forwarded-for";
	headers?: Record<string, string>;
	proxies: number;
	socket?: string;
}): Promise<string> => {
	const app = new Hono().get("/", (c) =>
		c.text(rateLimitClientIp(c, { header: header ?? null, proxies })),
	);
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

	it("ignores a forged Forwarded header when the proxy header is X-Forwarded-For", async () => {
		expect(
			await ipOf({
				headers: {
					forwarded: "for=victim",
					"x-forwarded-for": "6.6.6.6, 203.0.113.7",
				},
				proxies: 1,
				socket: "10.0.0.9",
			}),
		).toBe("203.0.113.7");
	});

	it("reads Forwarded, counting from the right, when it is the proxy header", async () => {
		expect(
			await ipOf({
				header: "forwarded",
				headers: {
					forwarded: 'for=6.6.6.6, for="[2001:db8::7]:4711";proto=https',
					"x-forwarded-for": "9.9.9.9",
				},
				proxies: 1,
				socket: "10.0.0.9",
			}),
		).toBe("2001:db8::7");
	});

	it("ignores Forwarded when no proxy is trusted", async () => {
		expect(
			await ipOf({
				header: "forwarded",
				headers: { forwarded: "for=6.6.6.6" },
				proxies: 0,
				socket: "10.0.0.9",
			}),
		).toBe("10.0.0.9");
	});

	it("keeps positions when a Forwarded element has no for", async () => {
		expect(
			await ipOf({
				header: "forwarded",
				headers: { forwarded: "for=6.6.6.6, for=203.0.113.7, proto=https" },
				proxies: 2,
				socket: "10.0.0.9",
			}),
		).toBe("203.0.113.7");
	});

	it("treats unknown and obfuscated Forwarded nodes as no address", async () => {
		for (const node of ["unknown", "_hidden", "victim"]) {
			expect(
				await ipOf({
					header: "forwarded",
					headers: { forwarded: `for=6.6.6.6, for=${node}` },
					proxies: 1,
					socket: "10.0.0.9",
				}),
			).toBe("10.0.0.9");
		}
	});

	it("is unknown where there is no socket", async () => {
		expect(await ipOf({ proxies: 0 })).toBe("unknown");
	});
});

describe("rateLimitKeyAddress", () => {
	it("keys an IPv6 address by its /64, so one client's addresses share one budget", () => {
		expect(rateLimitKeyAddress("2001:db8:1:2::1")).toBe(
			rateLimitKeyAddress("2001:db8:1:2:ffff:ffff:ffff:9"),
		);
		expect(rateLimitKeyAddress("2001:db8:1:2::1")).not.toBe(
			rateLimitKeyAddress("2001:db8:1:3::1"),
		);
	});

	it("keys an IPv4-mapped IPv6 address the same as its IPv4 form", () => {
		expect(rateLimitKeyAddress("::ffff:1.2.3.4")).toBe("1.2.3.4");
		expect(rateLimitKeyAddress("::ffff:1.2.3.4")).toBe(
			rateLimitKeyAddress("1.2.3.4"),
		);
	});

	it("keeps an IPv4 address and a non-IP fallback as they are", () => {
		expect(rateLimitKeyAddress("9.9.9.9")).toBe("9.9.9.9");
		expect(rateLimitKeyAddress("unknown")).toBe("unknown");
	});
});
