import { describe, expect, it } from "vitest";
import { analyticsOpen, analyticsOpenSettingsGet } from "./analytics-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

const steps: ShutdownSteps = { intakes: [], resources: [] };
const env = { OPENPANEL_CLIENT_ID: "id", OPENPANEL_CLIENT_SECRET: "secret" };

describe("analyticsOpen", () => {
	it("logs instead of sending, with nothing to close, when there are no credentials", () => {
		expect(analyticsOpen({ env: {}, steps }).steps).toEqual(steps);
	});

	it("logs instead of sending when the secret is missing", () => {
		expect(
			analyticsOpen({ env: { OPENPANEL_CLIENT_ID: "id" }, steps }).steps,
		).toEqual(steps);
	});

	it("logs instead of sending when the credentials are empty", () => {
		expect(
			analyticsOpen({
				env: { OPENPANEL_CLIENT_ID: "", OPENPANEL_CLIENT_SECRET: "" },
				steps,
			}).steps,
		).toEqual(steps);
	});

	it("sends with credentials and waits for its sends at shutdown", async () => {
		const opened = analyticsOpen({ env, steps });
		expect(opened.steps.resources.map((s) => s.name)).toEqual(["analytics"]);
		expect(steps.resources).toEqual([]);
		await expect(opened.steps.resources[0]?.close()).resolves.toBeUndefined();
	});

	it("accepts a self-hosted API URL", () => {
		const opened = analyticsOpen({
			env: { ...env, OPENPANEL_API_URL: "https://analytics.example.com/api" },
			steps,
		});
		expect(opened.steps.resources.map((s) => s.name)).toEqual(["analytics"]);
	});

	it("refuses an API URL that is not https", () => {
		expect(() =>
			analyticsOpen({
				env: { ...env, OPENPANEL_API_URL: "http://x.test" },
				steps,
			}),
		).toThrow(TypeError);
	});
});

describe("analyticsOpenSettingsGet", () => {
	it("has no client and no origin without a client ID", () => {
		expect(analyticsOpenSettingsGet({ env: {} })).toEqual({
			client: null,
			origins: [],
		});
		expect(
			analyticsOpenSettingsGet({ env: { OPENPANEL_CLIENT_ID: "" } }),
		).toEqual({ client: null, origins: [] });
	});

	it("opens the cloud client from a client ID alone, and never carries the secret", () => {
		const settings = analyticsOpenSettingsGet({ env });
		expect(settings.client).toEqual({ clientId: "id" });
		expect(JSON.stringify(settings)).not.toContain("secret");
		expect(settings.origins).toHaveLength(1);
		expect(settings.origins[0]).toMatch(/^https:\/\//);
	});

	it("carries a self-hosted API URL and allows its origin", () => {
		const settings = analyticsOpenSettingsGet({
			env: {
				...env,
				OPENPANEL_API_URL: "https://analytics.example.com/api",
			},
		});
		expect(settings.client).toEqual({
			apiUrl: "https://analytics.example.com/api",
			clientId: "id",
		});
		expect(settings.origins).toEqual(["https://analytics.example.com"]);
	});
});
