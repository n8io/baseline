import { createServer } from "node:http";
import { describe, expect, it, onTestFinished } from "vitest";
import {
	type ErrorTrackingSentryRelay,
	errorTrackingSentryRelayCreate,
} from "./error-tracking-sentry-relay.ts";

const eventId = "0af7651916cd43dd8448eb211c80319c";

type Sent = { body: string; url: string | undefined };

// Stands in for Sentry's ingestion: keeps each request and answers with `status` and `headers`.
const ingestOpen = async (
	status = 200,
	headers: Record<string, string> = {},
) => {
	const sent: Sent[] = [];
	const server = createServer((request, response) => {
		const chunks: Buffer[] = [];
		request.on("data", (chunk: Buffer) => chunks.push(chunk));
		request.on("end", () => {
			sent.push({ body: Buffer.concat(chunks).toString(), url: request.url });
			response.writeHead(status, headers).end("{}");
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const close = async () => {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	};
	onTestFinished(close);
	const dsn = new URL("http://public@127.0.0.1/1");
	const address = server.address();
	if (address === null || typeof address === "string") {
		throw new Error("expected a port");
	}
	dsn.port = String(address.port);
	return { close, dsn: dsn.href, sent };
};

const logged = "Error in a page; the page may be broken for that person";

const relayOpen = (dsn: string | null) => {
	const fields: unknown[] = [];
	const warnings: string[] = [];
	const relay = errorTrackingSentryRelayCreate({
		dsn,
		environment: "test",
		logger: {
			warn: (...args: unknown[]) => {
				fields.push(args[0]);
				warnings.push(String(args.at(-1)));
			},
		},
	});
	return { fields, relay, warnings };
};

const post = (relay: ErrorTrackingSentryRelay, body: string) =>
	relay(
		new Request("http://localhost/error-reports", {
			body,
			headers: { "user-agent": "Firefox/140" },
			method: "POST",
		}),
	);

const envelope = (event: unknown, type = "event"): string =>
	[
		{ dsn: "https://other@elsewhere.example/9", event_id: eventId },
		{ type },
		event,
	]
		.map((line) => JSON.stringify(line))
		.join("\n");

const event = {
	environment: "chosen by the page",
	event_id: eventId,
	exception: { values: [{ type: "TypeError", value: "bad name Bob" }] },
};

describe("errorTrackingSentryRelayCreate", () => {
	it("keeps the page's release on the report it sends on", async () => {
		const { dsn, sent } = await ingestOpen();
		const { relay } = relayOpen(dsn);

		await post(relay, envelope({ ...event, release: "0f1e2d3c" }));

		expect(sent[0]?.body).toContain('"release":"0f1e2d3c"');
	});

	it("sends a cleaned report to its own DSN, never the one the page names", async () => {
		const { dsn, sent } = await ingestOpen();
		const { relay, warnings } = relayOpen(dsn);

		expect((await post(relay, envelope(event))).status).toBe(200);

		expect(sent).toHaveLength(1);
		const url = new URL(sent[0]?.url ?? "", "http://localhost");
		expect(url.pathname).toBe("/api/1/envelope/");
		expect(url.searchParams.get("sentry_key")).toBe("public");
		expect(sent[0]?.body).not.toMatch(/Bob|elsewhere|chosen by the page/);
		const [header, item, report] = (sent[0]?.body ?? "")
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(header).toMatchObject({ event_id: eventId });
		expect(item).toEqual({ type: "event" });
		expect(report).toMatchObject({
			environment: "test",
			event_id: eventId,
			exception: { values: [{ type: "TypeError" }] },
			request: { headers: { "User-Agent": "Firefox/140" } },
			sdk: {
				name: "sentry.javascript.browser",
				settings: { infer_ip: "never" },
			},
		});
		expect(warnings).toEqual([logged]);
	});

	it("gives a report with no id one", async () => {
		const { dsn, sent } = await ingestOpen();
		await post(relayOpen(dsn).relay, envelope({ exception: event.exception }));
		const [header, , report] = (sent[0]?.body ?? "")
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(report.event_id).toMatch(/^[0-9a-f]{32}$/);
		expect(header.event_id).toBe(report.event_id);
	});

	it.each([
		["text", "not an envelope"],
		["nothing", ""],
		["a session", envelope({ status: "ok" }, "session")],
		["an event with no exception", envelope({ message: "hello" })],
	])("answers 400 to %s and sends nothing", async (_, body) => {
		const { dsn, sent } = await ingestOpen();
		expect((await post(relayOpen(dsn).relay, body)).status).toBe(400);
		expect(sent).toEqual([]);
	});

	it("passes on when Sentry says to slow down", async () => {
		const { dsn } = await ingestOpen(429, {
			"retry-after": "60",
			"x-sentry-rate-limits": "60:error:organization",
		});
		const { relay, warnings } = relayOpen(dsn);
		const response = await post(relay, envelope(event));
		expect(response.status).toBe(429);
		expect(Object.fromEntries(response.headers)).toEqual({
			"retry-after": "60",
			"x-sentry-rate-limits": "60:error:organization",
		});
		expect(warnings).toEqual([
			logged,
			"Sentry refused an error report; it is dropped",
		]);
	});

	it("answers 502 and warns when Sentry cannot be reached", async () => {
		const { close, dsn } = await ingestOpen();
		await close();
		const { relay, warnings } = relayOpen(dsn);
		expect((await post(relay, envelope(event))).status).toBe(502);
		expect(warnings).toEqual([
			logged,
			"Sentry could not be reached; the page's error report is dropped",
		]);
	});

	it("without a DSN, logs the cleaned report and sends nothing", async () => {
		const { fields, relay, warnings } = relayOpen(null);
		expect((await post(relay, envelope(event))).status).toBe(200);
		expect(warnings).toEqual([logged]);
		expect(fields).toEqual([
			{
				"exception.stacktrace": "TypeError",
				"exception.type": "TypeError",
				"user_agent.original": "Firefox/140",
			},
		]);
	});

	it("logs nothing for a post that holds no error", async () => {
		const { relay, warnings } = relayOpen(null);
		expect((await post(relay, "not an envelope")).status).toBe(400);
		expect(warnings).toEqual([]);
	});

	it("refuses a DSN that is none", () => {
		expect(() => relayOpen("nowhere")).toThrow(
			new TypeError("errorTrackingSentryRelayCreate: dsn is not a Sentry DSN"),
		);
	});
});
