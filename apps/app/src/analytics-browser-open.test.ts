import { describe, expect, it } from "vitest";
import { analyticsBrowserOpen } from "./analytics-browser-open.ts";

describe("analyticsBrowserOpen", () => {
	it("opens no client without a client ID", async () => {
		await expect(analyticsBrowserOpen({ settings: {} })).resolves.toBeNull();
	});

	it("opens a client from the client ID, and closes it", async () => {
		const analytics = await analyticsBrowserOpen({
			settings: { clientId: "c1" },
		});
		expect(analytics).not.toBeNull();
		await expect(analytics?.close()).resolves.toBeUndefined();
	});

	it("refuses an API URL that is not https", async () => {
		await expect(
			analyticsBrowserOpen({
				settings: { apiUrl: "http://x.test", clientId: "c1" },
			}),
		).rejects.toThrow(TypeError);
	});
});
