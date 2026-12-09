import { randomUUID } from "node:crypto";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "./integration-database.ts";
import { integrationSignIn, type SignedIn } from "./integration-sign-in.ts";
import {
	type OtlpReceiver,
	type OtlpSpan,
	otlpReceiverCanaries,
	otlpReceiverEnvCreate,
	otlpReceiverSignals,
	otlpReceiverSignalsLeaking,
	otlpReceiverSpanAncestors,
	otlpReceiverSpanAttribute,
	otlpReceiverSpanKindClient,
	otlpReceiverSpanKindServer,
	otlpReceiverStart,
} from "./otlp-receiver.ts";
import {
	type ProductionServer,
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

// telemetry-leak.test.ts covers routes every project has; this adds a use case, its pg queries
// and a Postgres error whose detail holds the canaries.
const fooName = `Canary ${otlpReceiverCanaries.email} ${otlpReceiverCanaries.card} ${otlpReceiverCanaries.health}`;
const clientSecret = `canary-client-secret-${randomUUID()}`;

let receiver: OtlpReceiver;
let server: ProductionServer;
let session: SignedIn;
let drop: () => Promise<void>;
let exitCode: number | null;
const responseBodies: string[] = [];

const request = async (path: string, init: RequestInit): Promise<number> => {
	const res = await fetch(`${server.url}${path}`, {
		...init,
		redirect: "manual",
	});
	responseBodies.push(await res.text());
	return res.status;
};

const apiPost = (body: unknown) =>
	request("/api/v1/foos", {
		body: JSON.stringify(body),
		headers: {
			authorization: session.authorization,
			"content-type": "application/json",
		},
		method: "POST",
	});

// The whole journey runs once; each test then reads what it left behind. A boot on a busy runner
// takes up to productionServerBootMs; the requests and the SIGTERM flush get 10 s more.
beforeAll(async () => {
	receiver = await otlpReceiverStart();
	const database = await integrationDatabaseCreate();
	drop = database.drop;
	server = await productionServerStart({
		databaseUrl: database.databaseUrl,
		env: {
			...otlpReceiverEnvCreate(receiver),
			AUTHN_CLIENT_SECRET: clientSecret,
			LOG_LEVEL: "trace",
		},
	});
	session = await integrationSignIn(server.url);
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
	// SIGTERM ends with telemetryShutdown, which flushes every signal.
	exitCode = await server.stop();
}, productionServerBootMs + 10_000);

afterAll(async () => {
	await server?.stop();
	await receiver?.close();
	await drop?.();
});

describe("telemetry from the production build with foo traffic", () => {
	it("exits 0 after SIGTERM", () => {
		expect(exitCode).toBe(0);
	});

	it("traces the HTTP server span to fooCreate to pg", () => {
		const spans = receiver.spans();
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
		const clientSpans = receiver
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
		expect(receiver.metrics().map((metric) => metric.name)).toEqual(
			expect.arrayContaining([
				"db.client.operation.duration",
				"db.client.connection.count",
			]),
		);
	});

	// piece-start: cache
	it("traces the cached read from fooGet to Redis", () => {
		const spans = receiver.spans();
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
		const list = receiver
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
			"access cookie": () => session.accessCookie,
			"bearer token": () => session.token,
			"card number": () => otlpReceiverCanaries.card,
			"client secret": () => clientSecret,
			email: () => otlpReceiverCanaries.email,
			"health term": () => otlpReceiverCanaries.health,
		}),
	)("never exports or prints the %s", (_name, value) => {
		expect(
			otlpReceiverSignalsLeaking(
				otlpReceiverSignals(server, receiver),
				value(),
			),
		).toEqual([]);
	});

	it("never sends the client secret in a response body", () => {
		expect(responseBodies).toHaveLength(5);
		for (const body of responseBodies) {
			expect(body).not.toContain(clientSecret);
		}
	});
});
