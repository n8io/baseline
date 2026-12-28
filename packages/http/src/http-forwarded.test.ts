import { describe, expect, it } from "vitest";
import {
	httpForwardedNodeAddress,
	httpForwardedParse,
} from "./http-forwarded.ts";

describe("httpForwardedParse", () => {
	it("reads one element per proxy, in order", () => {
		expect(
			httpForwardedParse(
				"for=192.0.2.43;proto=https, for=198.51.100.17;by=203.0.113.60;host=example.com",
			),
		).toStrictEqual([
			{ for: "192.0.2.43", proto: "https" },
			{ by: "203.0.113.60", for: "198.51.100.17", host: "example.com" },
		]);
	});

	it("unquotes values and keeps a quoted separator inside its value", () => {
		expect(
			httpForwardedParse('For="[2001:db8:cafe::17]:4711"; Host="a,b;c"'),
		).toStrictEqual([{ for: "[2001:db8:cafe::17]:4711", host: "a,b;c" }]);
	});

	it("skips unknown keys, malformed pairs and empty elements, and keeps the first of a repeated key", () => {
		expect(
			httpForwardedParse("secret=x;for;=y;for=1.1.1.1;for=2.2.2.2,, ;"),
		).toStrictEqual([{ for: "1.1.1.1" }]);
	});

	it("treats a header with an unterminated quote as malformed, so a proxy's element cannot be swallowed", () => {
		expect(
			httpForwardedParse('for="1.1.1.1;proto=https, for=2.2.2.2'),
		).toStrictEqual([]);
		expect(
			httpForwardedParse('for=9.9.9.9;by=", for=203.0.113.7'),
		).toStrictEqual([]);
		expect(httpForwardedParse('host="x\\", for=203.0.113.7')).toStrictEqual([]);
	});

	it("unescapes backslashes in a quoted value and keeps an escaped quote inside it", () => {
		expect(httpForwardedParse('for="a\\"b,c";proto=https')).toStrictEqual([
			{ for: 'a"b,c', proto: "https" },
		]);
		expect(httpForwardedParse('for="a\\\\b"')).toStrictEqual([{ for: "a\\b" }]);
	});

	it("is empty for no header", () => {
		expect(httpForwardedParse(null)).toStrictEqual([]);
		expect(httpForwardedParse(undefined)).toStrictEqual([]);
		expect(httpForwardedParse("")).toStrictEqual([]);
	});

	it("does not pollute prototypes", () => {
		expect(httpForwardedParse("__proto__=x;for=1.1.1.1")).toStrictEqual([
			{ for: "1.1.1.1" },
		]);
	});
});

describe("httpForwardedNodeAddress", () => {
	it("drops a port and the brackets of an IPv6 address", () => {
		expect(httpForwardedNodeAddress("192.0.2.43:47011")).toBe("192.0.2.43");
		expect(httpForwardedNodeAddress("[2001:db8::1]:4711")).toBe("2001:db8::1");
		expect(httpForwardedNodeAddress("[2001:db8::1]")).toBe("2001:db8::1");
	});

	it("returns an address, an obfuscated name or unknown as it is", () => {
		expect(httpForwardedNodeAddress("192.0.2.43")).toBe("192.0.2.43");
		expect(httpForwardedNodeAddress("_hidden")).toBe("_hidden");
		expect(httpForwardedNodeAddress("unknown")).toBe("unknown");
	});
});
