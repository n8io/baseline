import { randomUUID } from "node:crypto";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import { describe, expect, it } from "vitest";
import {
	type OtlpSpan,
	otlpReceiverCanaries,
	otlpReceiverSignals,
	otlpReceiverSignalsLeaking,
	otlpReceiverSpanAttribute,
	otlpReceiverSpanKindServer,
} from "./otlp-receiver.ts";
import { telemetryLeakJourneyUse } from "./telemetry-leak-journey.ts";

const clientSecret = `canary-client-secret-${randomUUID()}`;
// The canaries ride in queries and bodies; url.path is exported as is, so none goes there.
const canaryQuery = {
	card: otlpReceiverCanaries.card,
	email: otlpReceiverCanaries.email,
};
const canaryBody = JSON.stringify(otlpReceiverCanaries);

const journey = telemetryLeakJourneyUse({
	clientSecret,
	run: async ({ request, server, session }) => {
		// A sign-in that fails validation on a canary.
		expect(
			await request("/auth/sign-in", {
				body: new URLSearchParams({ who: otlpReceiverCanaries.email }),
				headers: { origin: server.url },
				method: "POST",
			}),
		).toBe(400);
		// A page load with the cookie and canaries in the query.
		expect(
			await request(
				sharedUrlPathCreate({ path: "/no-such-page", query: canaryQuery }),
				{
					headers: { cookie: session.cookie },
				},
			),
		).toBe(404);
		// The API with the bearer token.
		expect(
			await request("/api/v1/openapi.json", {
				headers: { authorization: session.authorization },
			}),
		).toBe(200);
		// An unknown API path with canaries in the query and the body.
		expect(
			await request(
				sharedUrlPathCreate({
					path: "/api/v1/no-such-thing",
					query: canaryQuery,
				}),
				{
					body: canaryBody,
					headers: {
						authorization: session.authorization,
						"content-type": "application/json",
					},
					method: "POST",
				},
			),
		).toBe(404);
	},
});

describe("telemetry from the production build", () => {
	it("exits 0 after SIGTERM", () => {
		expect(journey.exitCode).toBe(0);
	});

	it("traces the page load and replaces query values", () => {
		const page = journey.receiver
			.spans()
			.find(
				(span) =>
					span.kind === otlpReceiverSpanKindServer &&
					otlpReceiverSpanAttribute(span, "url.path") === "/no-such-page",
			);
		expect(page).toBeDefined();
		expect(otlpReceiverSpanAttribute(page as OtlpSpan, "url.query")).toBe(
			"card=REDACTED&email=REDACTED",
		);
	});

	it("exports pino records as OTLP logs", () => {
		const signals = otlpReceiverSignals(journey.server, journey.receiver);
		expect(signals["logs"]).toContain("Server listening");
	});

	it.each(
		Object.entries({
			"access cookie": () => journey.session.accessCookie,
			"bearer token": () => journey.session.token,
			"card number": () => otlpReceiverCanaries.card,
			"client secret": () => clientSecret,
			email: () => otlpReceiverCanaries.email,
			"health term": () => otlpReceiverCanaries.health,
		}),
	)("never exports or prints the %s", (_name, value) => {
		expect(
			otlpReceiverSignalsLeaking(
				otlpReceiverSignals(journey.server, journey.receiver),
				value(),
			),
		).toEqual([]);
	});

	it("answers an API problem with the trace id of its request's span", () => {
		const api = journey.receiver
			.spans()
			.find(
				(span) =>
					span.kind === otlpReceiverSpanKindServer &&
					otlpReceiverSpanAttribute(span, "url.path") ===
						"/api/v1/no-such-thing",
			);
		expect(api).toBeDefined();
		expect(JSON.parse(journey.responseBodies.at(-1) ?? "{}")).toMatchObject({
			code: "NotFound",
			traceId: api?.traceId,
		});
	});

	it("never sends the client secret in a response body", () => {
		expect(journey.responseBodies).toHaveLength(4);
		for (const body of journey.responseBodies) {
			expect(body).not.toContain(clientSecret);
		}
	});
});
