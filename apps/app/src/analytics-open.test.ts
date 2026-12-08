import { describe, expect, it } from "vitest";
import { analyticsOpen } from "./analytics-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

const steps: ShutdownSteps = { intakes: [], resources: [] };
const credentials = { clientId: "id", clientSecret: "secret" };

describe("analyticsOpen", () => {
	it("logs instead of sending, with nothing to close, when there are no credentials", () => {
		expect(analyticsOpen({ steps }).steps).toEqual(steps);
	});

	it("logs instead of sending when the secret is missing", () => {
		expect(analyticsOpen({ clientId: "id", steps }).steps).toEqual(steps);
	});

	it("sends to OpenPanel with credentials and waits for its sends at shutdown", async () => {
		const opened = analyticsOpen({ ...credentials, steps });
		expect(opened.steps.resources.map((s) => s.name)).toEqual(["analytics"]);
		expect(steps.resources).toEqual([]);
		await expect(opened.steps.resources[0]?.close()).resolves.toBeUndefined();
	});

	it("accepts a self-hosted API URL", () => {
		const opened = analyticsOpen({
			...credentials,
			apiUrl: "https://analytics.example.com/api",
			steps,
		});
		expect(opened.steps.resources.map((s) => s.name)).toEqual(["analytics"]);
	});

	it("refuses an API URL that is not https", () => {
		expect(() =>
			analyticsOpen({ ...credentials, apiUrl: "http://x.test", steps }),
		).toThrow(TypeError);
	});
});
