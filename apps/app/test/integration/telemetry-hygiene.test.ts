import { describe, expect, it } from "vitest";
import { otlpReceiverSignals } from "./otlp-receiver.ts";
import { telemetryHygieneProblems } from "./telemetry-hygiene-problems.ts";
import { telemetryLeakJourneyUse } from "./telemetry-leak-journey.ts";

// What the production build exports for ordinary traffic follows the OpenTelemetry naming rules and holds nothing
// shaped like personal data or a secret, whether or not a test planted it (telemetry-leak.test.ts plants canaries).
const journey = telemetryLeakJourneyUse({
	clientSecret: "hygiene-client-secret-0123456789abcdef",
	run: async ({ request, session }) => {
		await request("/api/v1/openapi.json", {
			headers: { authorization: session.authorization },
		});
		await request("/", { headers: { cookie: session.cookie } });
		await request("/no-such-page", { headers: { cookie: session.cookie } });
	},
});

describe("telemetry hygiene from the production build", () => {
	it("exports spans, metrics and logs", () => {
		expect(journey.receiver.spans().length).toBeGreaterThan(3);
		expect(journey.receiver.metrics().length).toBeGreaterThan(3);
		expect(
			otlpReceiverSignals(journey.server, journey.receiver)["logs"],
		).not.toBe("");
	});

	it("follows the naming rules and holds no personal data shape", () => {
		expect(
			telemetryHygieneProblems({
				metrics: journey.receiver.metrics(),
				signals: otlpReceiverSignals(journey.server, journey.receiver),
				spans: journey.receiver.spans(),
			}),
		).toEqual([]);
	});
});
