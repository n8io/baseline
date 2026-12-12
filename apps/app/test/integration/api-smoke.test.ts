import { spawn } from "node:child_process";
import { once } from "node:events";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { childEnvCreate } from "../../scripts/child-env.ts";
import {
	type ProductionServer,
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

// Budgets: a boot or a call that takes longer than these is a regression to fix, not a number to raise.
// The boot budget is the suite's own boot allowance; the call budget is for a memory-adapter route.
const callBudgetMs = 1_000;

// Runs `pnpm api-smoke` the way a developer does: the preload alone, then the script.
const apiSmokeRun = async (args: string[]) => {
	const child = spawn(
		process.execPath,
		["--import", "./src/preload.ts", "scripts/api-smoke.ts", ...args],
		{
			env: childEnvCreate({
				LOG_LEVEL: "fatal",
				// No collector runs here, and a failed last export would hold the exit for seconds.
				OTEL_LOGS_EXPORTER: "none",
				OTEL_METRICS_EXPORTER: "none",
				OTEL_TRACES_EXPORTER: "none",
			}),
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	let output = "";
	for (const stream of [child.stdout, child.stderr]) {
		stream.on("data", (chunk) => {
			output += String(chunk);
		});
	}
	const [code] = await once(child, "close");
	return { code: code as number | null, output };
};

let server: ProductionServer;
let bootMs = 0;

// The cold boot of the production build is the slow part, so it happens once, in the hook.
beforeAll(async () => {
	const started = performance.now();
	server = await productionServerStart({ databaseUrl: "memory://" });
	bootMs = performance.now() - started;
}, productionServerBootMs);

afterAll(async () => {
	await server?.stop();
});

describe("pnpm api-smoke", () => {
	it("calls every route that needs no input on a served memory app, exits 0 and stays inside the boot and latency budgets", async () => {
		const { code, output } = await apiSmokeRun(["--url", server.url]);

		expect(output).toContain("ok   GET /api/v1/openapi.json 200");
		expect(output).toMatch(/api-smoke: (\d+) of \1 calls ok/);
		expect(output).not.toContain("FAIL");
		expect(code).toBe(0);

		const callMs = [...output.matchAll(/^ok\s+\S+ \S+ \d+ (\d+)ms$/gm)].map(
			(match) => Number(match[1]),
		);
		expect(callMs.length).toBeGreaterThan(0);
		expect(
			Math.max(...callMs),
			`slowest call, budget ${callBudgetMs} ms`,
		).toBeLessThan(callBudgetMs);
		expect(bootMs, "boot").toBeLessThan(productionServerBootMs);
	});

	it("exits 1 and says why when nothing answers before the deadline", async () => {
		const { code, output } = await apiSmokeRun([
			"--url",
			"http://127.0.0.1:1",
			"--wait",
			"1",
		]);

		expect(output).toContain("did not answer in time");
		expect(code).toBe(1);
	});
});
