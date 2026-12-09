import { describe, expect, it } from "vitest";
import {
	analyticsOpenpanelApiUrlDefault,
	analyticsOpenpanelApiUrlParse,
} from "./analytics-openpanel-api-url.ts";

describe("analyticsOpenpanelApiUrlParse", () => {
	it("defaults to OpenPanel cloud", () => {
		expect(analyticsOpenpanelApiUrlDefault).toBe("https://api.openpanel.dev");
	});

	it.each([
		["https://analytics.example.com/api", "https://analytics.example.com/api/"],
		[
			"https://analytics.example.com/api/",
			"https://analytics.example.com/api/",
		],
		[
			"https://analytics.example.com/api//",
			"https://analytics.example.com/api/",
		],
		["https://analytics.example.com", "https://analytics.example.com/"],
		[
			"https://analytics.example.com:8443/",
			"https://analytics.example.com:8443/",
		],
	])("accepts %s as %s", (given, expected) => {
		expect(analyticsOpenpanelApiUrlParse(given).href).toBe(expected);
	});

	it.each([
		"",
		"analytics.example.com",
		"http://analytics.example.com/api",
		"https://analytics.example.com/api?x=1",
		"https://analytics.example.com/api?",
		"https://analytics.example.com/api#x",
		"https://analytics.example.com/api#",
		"https://user@analytics.example.com/api",
		"https://user:pass@analytics.example.com/api",
	])("refuses %j", (given) => {
		expect(() => analyticsOpenpanelApiUrlParse(given)).toThrow(TypeError);
		expect(() => analyticsOpenpanelApiUrlParse(given)).toThrow(
			/^analyticsOpenpanelCreate: vendor\.apiUrl must be an https URL/,
		);
	});
});
