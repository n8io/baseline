import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { childEnvCreate } from "../../scripts/child-env.ts";
import { errorTrackingIngestOpen } from "../error-tracking-ingest-open.ts";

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
