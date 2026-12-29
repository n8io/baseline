import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	sharedUrlIsLoopback,
	sharedUrlPathCreate,
	sharedUrlQueryRedact,
} from "./shared-url.ts";

describe("sharedUrlIsLoopback", () => {
	it.each([
		"http://localhost:3000",
		"http://127.0.0.1",
		"http://127.12.0.9:8080/x",
		"http://[::1]:3000",
		"https://localhost",
		"http://app.localhost/mcp",
		"http://a.b.LOCALHOST:3000",
	])("accepts %s", (url) => {
		expect(sharedUrlIsLoopback(url)).toBe(true);
	});

	it.each([
		"http://example.com",
		"http://localhost.example.com",
		"http://app.localhost.example.com",
		"http://applocalhost",
		"http://127.0.0.1.example.com",
		"http://128.0.0.1",
		"http://127.0.0.256",
		"http://10.0.0.1",
		"http://[::2]",
		"not a url",
		"",
	])("refuses %s", (url) => {
		expect(sharedUrlIsLoopback(url)).toBe(false);
	});
});

describe("sharedUrlPathCreate", () => {
	it.each([
		[{ path: "/foos" }, "/foos"],
		[{ path: "/foos", query: {} }, "/foos"],
		[{ path: "/foos", query: null }, "/foos"],
		[{ path: "/", query: { a: "1" } }, "/?a=1"],
		[
			{ path: "/foos", query: { cursor: "a/b c&d=e" } },
			"/foos?cursor=a%2Fb+c%26d%3De",
		],
		[{ path: "/foos?x=1", query: { y: "2" } }, "/foos?x=1&y=2"],
		[{ path: "/foos#top", query: { y: "2" } }, "/foos?y=2#top"],
		[
			{
				path: "/a b/%2F",
				query: [
					["k", "v"],
					["k", "w"],
				],
			},
			"/a%20b/%2F?k=v&k=w",
		],
		[
			{ path: "/auth/sign-in", query: { returnTo: "/foos?page=2" } },
			"/auth/sign-in?returnTo=%2Ffoos%3Fpage%3D2",
		],
	])("builds %j as %s", (input, expected) => {
		expect(sharedUrlPathCreate(input)).toBe(expected);
	});

	it.each(["//evil.example/x", "https://evil.example/x", "\\\\evil.example"])(
		"refuses %s, which names another host",
		(path) => {
			expect(() => sharedUrlPathCreate({ path })).toThrow(TypeError);
		},
	);

	it("reads back every query pair, on the path it was given, never leaving the origin", async () => {
		await fc.assert(
			fc.property(
				fc.array(fc.tuple(fc.string(), fc.string())),
				fc
					.array(fc.stringMatching(/^[a-z0-9-]+$/))
					.map((segments) => `/${segments.join("/")}`),
				(pairs, path) => {
					const built = sharedUrlPathCreate({ path, query: pairs });
					const parsed = new URL(built, "http://origin.test");
					expect(parsed.origin).toBe("http://origin.test");
					expect(parsed.pathname).toBe(path);
					expect([...parsed.searchParams]).toEqual(pairs);
					expect(built.startsWith(path)).toBe(true);
				},
			),
		);
	});
});

describe("sharedUrlQueryRedact", () => {
	it("replaces the value of a sensitive parameter and keeps the rest", () => {
		expect(
			sharedUrlQueryRedact({
				query: "code=abc&page=2&flag&state=xyz&q=hello",
			}),
		).toBe("code=REDACTED&page=2&flag&state=REDACTED&q=hello");
	});

	it.each([
		"token",
		"Token",
		"access_token",
		"accessToken",
		"X-Api-Key",
		"api_key",
		"key",
		"client_secret",
		"access_key",
		"private_key",
		"signing_key",
		"session_key",
		"apikey",
		"auth",
		"session",
		"sid",
		"otp",
		"pwd",
		"pass",
		"bearer",
		"csrf",
		"X-XSRF-Token",
		"cookie",
		"signature",
		"X-Amz-Signature",
		"sig",
		"password",
		"sessionid",
		"jwt",
		"auth",
		"id%5Ftoken",
	])("redacts %s whatever its case", (key) => {
		expect(sharedUrlQueryRedact({ query: `${key}=canary&page=2` })).toBe(
			`${key}=REDACTED&page=2`,
		);
	});

	it("keeps a parameter that only resembles a credential", () => {
		expect(
			sharedUrlQueryRedact({ query: "tokenCount=3&keyword=a&codes=b" }),
		).toBe("tokenCount=3&keyword=a&codes=b");
	});

	it("keeps a leading question mark and an empty query", () => {
		expect(sharedUrlQueryRedact({ query: "?token=a&b=c" })).toBe(
			"?token=REDACTED&b=c",
		);
		expect(sharedUrlQueryRedact({ query: "" })).toBe("");
	});

	it("replaces every value with all: true, keeping every key", () => {
		expect(sharedUrlQueryRedact({ all: true, query: "a=1&b&c=" })).toBe(
			"a=REDACTED&b&c=REDACTED",
		);
	});

	it("never leaves a sensitive value, whatever the input", async () => {
		await fc.assert(
			fc.property(fc.string(), fc.string(), (value, other) => {
				const query = [
					"token=",
					value.replace(/&/g, ""),
					"&x=",
					other.replace(/&/g, ""),
				].join("");
				expect(sharedUrlQueryRedact({ query }).split("&")[0]).toBe(
					"token=REDACTED",
				);
			}),
		);
	});
});
