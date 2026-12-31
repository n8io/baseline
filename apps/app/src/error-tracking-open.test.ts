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

// .env.test sets LOG_LEVEL silent, and a level that is off reaches no listener.
const errorLevelOpen = (): void => {
	const { level } = logger;
	const writable = logger as { level: string };
	writable.level = "error";
	onTestFinished(() => {
		writable.level = level;
	});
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

	it("names the release, the entry point and the queue on each report", async () => {
		stdoutCapture();
		const { bodies, dsn } = await ingestOpen();
		errorLevelOpen();
		const opened = errorTrackingOpen({
			entryPoint: "worker",
			env: { APP_ENV: "test", APP_RELEASE: "0f1e2d3c", SENTRY_DSN: dsn },
			steps,
		});

		logger.error(
			{ err: new Error("boom"), queue: "invoices" },
			"Job failed; will retry",
		);
		await opened.resources[0]?.close();

		expect(bodies).toHaveLength(1);
		expect(bodies[0]).toContain('"release":"0f1e2d3c"');
		expect(bodies[0]).toContain('"entry_point":"worker"');
		expect(bodies[0]).toContain('"queue":"invoices"');
	});

	it("reports each error the logger logs until shutdown, then closes", async () => {
		const written = stdoutCapture();
		const { bodies, dsn } = await ingestOpen();
		errorLevelOpen();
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
		expect(bodies[0]).toContain("Queue error; the queue keeps polling");
		expect(bodies[0]).not.toContain("boom");

		expect(written.join("")).toContain(
			"Queue error; the queue keeps polling and logs this at most once per 30 s",
		);
	});
});

describe("errorTrackingOpenRelayGet", () => {
	const report = { exception: { values: [{ type: "RangeError" }] } };
	const post = (dsn: string) => {
		const { path, relay } = errorTrackingOpenRelayGet({
			env: { APP_ENV: "test", SENTRY_DSN: dsn },
		});
		return relay(
			new Request(new URL(path, "http://localhost"), {
				body: ["{}", '{"type":"event"}', JSON.stringify(report)].join("\n"),
				method: "POST",
			}),
		);
	};

	it("takes a page's report without a DSN", async () => {
		expect((await post("")).status).toBe(200);
	});

	it("hands a page's report on to the DSN, under this deployment's name", async () => {
		const { bodies, dsn } = await ingestOpen();
		expect((await post(dsn)).status).toBe(200);
		expect(bodies).toHaveLength(1);
		expect(bodies[0]).toContain('"RangeError"');
		expect(bodies[0]).toContain('"environment":"test"');
	});
});
