import { randomUUID } from "node:crypto";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import { describe, expect, it } from "vitest";
import {
	type OtlpSpan,
	otlpReceiverCanaries,
	otlpReceiverSignals,
	otlpReceiverSignalsLeaking,
	otlpReceiverSpanAncestors,
	otlpReceiverSpanAttribute,
	otlpReceiverSpanKindClient,
	otlpReceiverSpanKindServer,
} from "./otlp-receiver.ts";
import { telemetryLeakJourneyUse } from "./telemetry-leak-journey.ts";

// telemetry-leak.test.ts covers routes every project has; this adds a use case, its pg queries
// and a Postgres error whose detail holds the canaries.
const fooName = `Canary ${otlpReceiverCanaries.email} ${otlpReceiverCanaries.card} ${otlpReceiverCanaries.health}`;
const clientSecret = `canary-client-secret-${randomUUID()}`;

const journey = telemetryLeakJourneyUse({
	clientSecret,
	run: async ({ request, responseBodies, session }) => {
		const apiPost = (body: unknown) =>
			request("/api/v1/foos", {
				body: JSON.stringify(body),
				headers: {
					authorization: session.authorization,
					"content-type": "application/json",
				},
				method: "POST",
			});
		expect(await apiPost({ name: fooName })).toBe(201);
		// The repeat fails on the unique name: Postgres's 23505 detail now holds the canaries.
		expect(await apiPost({ name: fooName })).toBe(409);
		// An unknown key holding a canary fails validation.
		expect(
			await apiPost({ name: "Other", note: otlpReceiverCanaries.email }),
		).toBe(400);
		expect(
			await request(
				sharedUrlPathCreate({
					path: "/foos",
					query: { cursor: otlpReceiverCanaries.email },
				}),
				{
					headers: { cookie: session.cookie },
				},
			),
		).toBe(200);
		expect(responseBodies.at(-1)).toContain(fooName);
		// A read by id goes through the cache.
		const { id } = JSON.parse(responseBodies[0] ?? "{}") as { id: string };
		expect(
			await request(`/api/v1/foos/${id}`, {
				headers: { authorization: session.authorization },
			}),
		).toBe(200);
	},
});

describe("telemetry from the production build with foo traffic", () => {
	it("exits 0 after SIGTERM", () => {
		expect(journey.exitCode).toBe(0);
	});

	it("traces the HTTP journey.server span to fooCreate to pg", () => {
		const spans = journey.receiver.spans();
		const created = spans.find(
			(span) =>
				span.kind === otlpReceiverSpanKindServer &&
				span.name === "POST /api/v1/foos" &&
				otlpReceiverSpanAttribute(span, "http.response.status_code") === "201",
		);
		expect(created).toBeDefined();
		const useCase = spans.find(
			(span) =>
				span.name === "fooCreate" &&
				otlpReceiverSpanAncestors(span, spans).includes(created as OtlpSpan),
		);
		expect(useCase).toBeDefined();
		const queries = spans.filter(
			(span) =>
				span.kind === otlpReceiverSpanKindClient &&
				otlpReceiverSpanAttribute(span, "db.system.name") === "postgresql" &&
				otlpReceiverSpanAncestors(span, spans).includes(useCase as OtlpSpan),
		);
		expect(queries.length).toBeGreaterThan(0);
	});

	// Boot and queue setup run outside any trace and make no span. The Redis instrumentation
	// still makes one redis-connect span per connection it opens.
	it("makes no Postgres or Redis span outside a trace", () => {
		const clientSpans = journey.receiver
			.spans()
			.filter(
				(span) =>
					otlpReceiverSpanAttribute(span, "db.system.name") !== undefined,
			);
		expect(clientSpans.length).toBeGreaterThan(0);
		expect(
			clientSpans
				.filter((span) => !span.parentSpanId)
				.map((span) => span.name)
				.filter((name) => name !== "redis-connect"),
		).toEqual([]);
	});

	// pg metrics start with the first query inside a trace, like its spans.
	it("exports pg client metrics", () => {
		expect(journey.receiver.metrics().map((metric) => metric.name)).toEqual(
			expect.arrayContaining([
				"db.client.operation.duration",
				"db.client.connection.count",
			]),
		);
	});

	// piece-start: cache
	it("traces the cached read from fooGet to Redis", () => {
		const spans = journey.receiver.spans();
		const commands = spans.filter(
			(span) =>
				otlpReceiverSpanAttribute(span, "db.system.name") === "redis" &&
				otlpReceiverSpanAncestors(span, spans).some(
					(parent) => parent.name === "fooGet",
				),
		);
		expect(commands.map((span) => span.name)).toEqual([
			"redis-GET",
			"redis-SET",
		]);
	});
	// piece-end: cache

	it("replaces the list page's cursor value", () => {
		const list = journey.receiver
			.spans()
			.find(
				(span) =>
					span.kind === otlpReceiverSpanKindServer &&
					otlpReceiverSpanAttribute(span, "url.path") === "/foos",
			);
		expect(list).toBeDefined();
		expect(otlpReceiverSpanAttribute(list as OtlpSpan, "url.query")).toBe(
			"cursor=REDACTED",
		);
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

	it("never sends the client secret in a response body", () => {
		expect(journey.responseBodies).toHaveLength(5);
		for (const body of journey.responseBodies) {
			expect(body).not.toContain(clientSecret);
		}
	});
});
