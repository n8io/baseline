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
	otlpReceiverSpanAttribute,
	otlpReceiverSpanKindServer,
	otlpReceiverStart,
} from "./otlp-receiver.ts";
import {
	type ProductionServer,
	productionServerStart,
} from "./production-server.ts";

const clientSecret = `canary-client-secret-${randomUUID()}`;
// The canaries ride in queries and bodies; url.path is exported as is, so none goes there.
const canaryQuery = {
	card: otlpReceiverCanaries.card,
	email: otlpReceiverCanaries.email,
};
const canaryBody = JSON.stringify(otlpReceiverCanaries);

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

// The whole journey runs once, through routes every project has; each test reads what it left.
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
	// SIGTERM ends with telemetryShutdown, which flushes every signal.
	exitCode = await server.stop();
});

afterAll(async () => {
	await server?.stop();
	await receiver?.close();
	await drop?.();
});

describe("telemetry from the production build", () => {
	it("exits 0 after SIGTERM", () => {
		expect(exitCode).toBe(0);
	});

	it("traces the page load and replaces query values", () => {
		const page = receiver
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
		const signals = otlpReceiverSignals(server, receiver);
		expect(signals["logs"]).toContain("Server listening");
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

	it("answers an API problem with the trace id of its request's span", () => {
		const api = receiver
			.spans()
			.find(
				(span) =>
					span.kind === otlpReceiverSpanKindServer &&
					otlpReceiverSpanAttribute(span, "url.path") ===
						"/api/v1/no-such-thing",
			);
		expect(api).toBeDefined();
		expect(JSON.parse(responseBodies.at(-1) ?? "{}")).toMatchObject({
			code: "NotFound",
			traceId: api?.traceId,
		});
	});

	it("never sends the client secret in a response body", () => {
		expect(responseBodies).toHaveLength(4);
		for (const body of responseBodies) {
			expect(body).not.toContain(clientSecret);
		}
	});
});
