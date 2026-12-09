import { describe, expect, it } from "vitest";
import { analyticsOpenpanelOrigins } from "./analytics-openpanel-origins.ts";

describe("analyticsOpenpanelOrigins", () => {
	it("is OpenPanel cloud's origin without an apiUrl", () => {
		const cloud = ["https://api.openpanel.dev"];
		expect(analyticsOpenpanelOrigins()).toEqual(cloud);
		expect(analyticsOpenpanelOrigins({ vendor: null })).toEqual(cloud);
		expect(analyticsOpenpanelOrigins({ vendor: { apiUrl: "" } })).toEqual(
			cloud,
		);
	});

	it("drops the path of a self-hosted apiUrl", () => {
		expect(
			analyticsOpenpanelOrigins({
				vendor: { apiUrl: "https://analytics.example.com/api/" },
			}),
		).toEqual(["https://analytics.example.com"]);
	});

	it("throws for an apiUrl that is not a plain https URL", () => {
		expect(() =>
			analyticsOpenpanelOrigins({
				vendor: { apiUrl: "http://analytics.example.com" },
			}),
		).toThrow(TypeError);
	});
});
