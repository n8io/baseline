import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sharedUrlIsLoopback, sharedUrlPathCreate } from "./shared-url.ts";

describe("sharedUrlIsLoopback", () => {
	it.each([
		"http://localhost:3000",
		"http://127.0.0.1",
		"http://127.12.0.9:8080/x",
		"http://[::1]:3000",
		"https://localhost",
	])("accepts %s", (url) => {
		expect(sharedUrlIsLoopback(url)).toBe(true);
	});

	it.each([
		"http://example.com",
		"http://localhost.example.com",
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

	it("reads back every query pair, on the path it was given, never leaving the origin", () => {
		fc.assert(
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
