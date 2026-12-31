import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { describe, expect, it, onTestFinished } from "vitest";
import { childEnvCreate } from "../../scripts/child-env.ts";

// Stands in for Sentry's ingestion for one test: keeps each request body and answers 200.
const errorTrackingIngestOpen = async () => {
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

const execFileAsync = promisify(execFile);

describe("error tracking in migrate", () => {
	it("reports a failed migrate before it exits", async () => {
		const { bodies, dsn } = await errorTrackingIngestOpen();

		// Nothing listens on port 1, so Postgres cannot be reached.
		const failed = await execFileAsync(
			"node",
			["--import", "varlock/auto-load", "src/migrate.ts"],
			{
				env: childEnvCreate({
					APP_ENV: "test",
					APP_RELEASE: "0f1e2d3c",
					DATABASE_MIGRATE_URL: "",
					DATABASE_URL: "postgres://app@127.0.0.1:1/app",
					LOG_LEVEL: "error",
					SENTRY_DSN: dsn,
				}),
			},
		).catch((error: { code: number }) => error);

		expect(failed).toMatchObject({ code: 1 });
		expect(bodies).toHaveLength(1);
		expect(bodies[0]).toContain('"entry_point":"migrate"');
		expect(bodies[0]).toContain('"release":"0f1e2d3c"');
	});
});
