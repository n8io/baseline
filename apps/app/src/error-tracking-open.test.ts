import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { loggerCreate } from "@n8io/baseline-logger";
import { describe, expect, it, onTestFinished } from "vitest";
import {
	errorTrackingOpen,
	errorTrackingOpenRelayGet,
} from "./error-tracking-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

const logger = loggerCreate();

const steps: ShutdownSteps = { intakes: [], resources: [] };

// The logger writes JSON lines to process.stdout; the errors this file logs on purpose would
// otherwise show up as error-level lines in a green run. Returns what the logger wrote.
const stdoutCapture = (): string[] => {
	const lines: string[] = [];
	const { write } = process.stdout;
	process.stdout.write = ((chunk: string | Uint8Array) => {
		lines.push(String(chunk));
		return true;
	}) as typeof process.stdout.write;
	onTestFinished(() => {
		process.stdout.write = write;
	});
	return lines;
};

// Stands in for Sentry's ingestion: keeps each request body and answers 200.
const ingestOpen = async () => {
	const bodies: string[] = [];
	const server = createServer((request, response) => {
		const chunks: Buffer[] = [];
		request.on("data", (chunk: Buffer) => chunks.push(chunk));
		request.on("end", () => {
			bodies.push(Buffer.concat(chunks).toString());
			response.setHeader("content-type", "application/json");
			response.end("{}");
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	onTestFinished(async () => {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	});
	const { port } = server.address() as AddressInfo;
	const dsn = new URL("http://127.0.0.1/1");
	dsn.username = "public";
	dsn.port = String(port);
	return { bodies, dsn: dsn.href };
};

describe("errorTrackingOpen", () => {
	it("reports nothing, with nothing to close, when there is no DSN", () => {
		expect(errorTrackingOpen({ env: { APP_ENV: "test" }, steps })).toEqual(
			steps,
		);
	});

	it("reports nothing when the DSN is empty", () => {
		expect(
			errorTrackingOpen({ env: { APP_ENV: "test", SENTRY_DSN: "" }, steps }),
		).toEqual(steps);
	});

	it("reports each error the logger logs until shutdown, then closes", async () => {
		const written = stdoutCapture();
		const { bodies, dsn } = await ingestOpen();
		// .env.test sets LOG_LEVEL silent, and a level that is off reaches no listener.
		const level = logger.level;
		const writable = logger as { level: string };
		writable.level = "error";
		onTestFinished(() => {
			writable.level = level;
		});
		const opened = errorTrackingOpen({
			env: { APP_ENV: "test", SENTRY_DSN: dsn },
			steps,
		});
		class QueueFailure extends Error {}

		logger.error(
			{ err: new QueueFailure("boom") },
			"Queue error; the queue keeps polling and logs this at most once per 30 s",
		);

		expect(opened.resources.map((s) => s.name)).toEqual(["error tracking"]);
		await opened.resources[0]?.close();
		expect(bodies).toHaveLength(1);
		expect(bodies[0]).toContain("QueueFailure");

		expect(written.join("")).toContain(
			"Queue error; the queue keeps polling and logs this at most once per 30 s",
		);
	});
});

describe("errorTrackingOpenRelayGet", () => {
	it("is null without a DSN, so no page reports", () => {
		expect(errorTrackingOpenRelayGet({ env: { APP_ENV: "test" } })).toBeNull();
		expect(
			errorTrackingOpenRelayGet({ env: { APP_ENV: "test", SENTRY_DSN: "" } }),
		).toBeNull();
	});

	it("hands a page's report on to the DSN, under this deployment's name", async () => {
		const { bodies, dsn } = await ingestOpen();
		const opened = errorTrackingOpenRelayGet({
			env: { APP_ENV: "test", SENTRY_DSN: dsn },
		});
		const report = { exception: { values: [{ type: "RangeError" }] } };
		if (!opened) throw new Error("expected a relay");
		const response = await opened.relay(
			new Request("http://localhost/error-reports", {
				body: ["{}", '{"type":"event"}', JSON.stringify(report)].join("\n"),
				method: "POST",
			}),
		);
		expect(opened.path).toBe("/error-reports");
		expect(response.status).toBe(200);
		expect(bodies).toHaveLength(1);
		expect(bodies[0]).toContain('"RangeError"');
		expect(bodies[0]).toContain('"environment":"test"');
	});
});
