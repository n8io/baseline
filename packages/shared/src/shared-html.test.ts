import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sharedHtmlEscape, sharedHtmlJsonEscape } from "./shared-html.ts";

describe("sharedHtmlEscape", () => {
	it("escapes the five characters that break out of text or a quoted attribute", () => {
		expect(sharedHtmlEscape(`<img src=x onerror="a('b')">&`)).toBe(
			"&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;",
		);
	});

	it("escapes an ampersand once", () => {
		expect(sharedHtmlEscape("&amp;")).toBe("&amp;amp;");
	});

	it("leaves plain text alone", () => {
		expect(sharedHtmlEscape("Ada Lovelace")).toBe("Ada Lovelace");
	});

	it("never leaves a raw markup character", async () => {
		await fc.assert(
			fc.property(fc.string(), (text) => {
				expect(sharedHtmlEscape(text)).not.toMatch(/[<>"']/);
			}),
		);
	});
});

describe("sharedHtmlJsonEscape", () => {
	it("keeps a script tag in a string from closing the block", () => {
		const json = sharedHtmlJsonEscape({
			x: "</script><script>alert(1)</script>",
		});
		expect(json).not.toContain("<");
		expect(JSON.parse(json)).toEqual({
			x: "</script><script>alert(1)</script>",
		});
	});

	it("escapes >, & and the line and paragraph separators", () => {
		const json = sharedHtmlJsonEscape({ x: "a>b&c\u2028d\u2029e" });
		expect(json).not.toMatch(/[<>&\u2028\u2029]/);
		expect(JSON.parse(json)).toEqual({ x: "a>b&c\u2028d\u2029e" });
	});

	it("round-trips any JSON value and never emits a raw dangerous character", async () => {
		await fc.assert(
			fc.property(fc.jsonValue(), fc.string(), (value, text) => {
				const json = sharedHtmlJsonEscape({ text, value });
				expect(json).not.toMatch(/[<>&\u2028\u2029]/);
				expect(JSON.parse(json)).toEqual(
					JSON.parse(JSON.stringify({ text, value })),
				);
			}),
		);
	});

	it("throws on a value JSON cannot hold", () => {
		expect(() => sharedHtmlJsonEscape(undefined)).toThrow(TypeError);
	});
});
