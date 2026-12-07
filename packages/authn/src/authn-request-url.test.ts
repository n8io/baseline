import { describe, expect, it } from "vitest";
import {
	authnRequestUrlIsData,
	authnRequestUrlPagePath,
	authnRequestUrlPublic,
} from "./authn-request-url.ts";

describe("authnRequestUrlPagePath", () => {
	it.each([
		["https://app.test/foos", "/foos"],
		["https://app.test/foos?page=2", "/foos?page=2"],
		["https://app.test/foos.data?_routes=root", "/foos"],
		["https://app.test/foos.data?page=2&_routes=root", "/foos?page=2"],
		["https://app.test/_.data", "/"],
		["https://app.test/foos/_.data", "/foos/"],
		["https://app.test/a.data/b.data", "/a.data/b"],
		["https://app.test/_.data/_.data", "/_.data/"],
		["https://app.test/foos.data.json", "/foos.data.json"],
	])("maps %s to %s", (url, path) => {
		expect(authnRequestUrlPagePath(new URL(url))).toBe(path);
	});
});

describe("authnRequestUrlPublic", () => {
	it("puts the path on the configured origin", () => {
		expect(authnRequestUrlPublic("https://app.example", "/cb").href).toBe(
			"https://app.example/cb",
		);
	});

	it("keeps a port", () => {
		expect(authnRequestUrlPublic("http://localhost:3000", "/").href).toBe(
			"http://localhost:3000/",
		);
	});
});

describe("authnRequestUrlIsData", () => {
	it.each([
		["/foos.data", true],
		["/_.data", true],
		["/foos", false],
		["/data", false],
	])("reads %s as a data request: %s", (path, expected) => {
		expect(authnRequestUrlIsData(new URL(`https://app.test${path}`))).toBe(
			expected,
		);
	});
});
