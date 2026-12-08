import { describe, expect, it } from "vitest";
import { analyticsOpenpanelOrigin } from "./analytics-openpanel-origin.ts";

describe("analyticsOpenpanelOrigin", () => {
	it("is OpenPanel cloud's origin without an apiUrl", () => {
		expect(analyticsOpenpanelOrigin()).toBe("https://api.openpanel.dev");
		expect(analyticsOpenpanelOrigin(null)).toBe("https://api.openpanel.dev");
		expect(analyticsOpenpanelOrigin("")).toBe("https://api.openpanel.dev");
	});

	it("drops the path of a self-hosted apiUrl", () => {
		expect(analyticsOpenpanelOrigin("https://analytics.example.com/api/")).toBe(
			"https://analytics.example.com",
		);
	});

	it("throws for an apiUrl that is not a plain https URL", () => {
		expect(() =>
			analyticsOpenpanelOrigin("http://analytics.example.com"),
		).toThrow(TypeError);
	});
});
