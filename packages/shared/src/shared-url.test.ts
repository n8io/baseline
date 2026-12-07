import { describe, expect, it } from "vitest";
import { sharedUrlIsLoopback } from "./shared-url.ts";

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
