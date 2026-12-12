import { spawn } from "node:child_process";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import { childEnvCreate } from "../scripts/child-env.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./**/*.ts", "../.env.*"], { query: "?raw" });

// How long one seed child may take. Each run is a cold node start plus a full `varlock load`, which on a
// 2-CPU CI runner with turbo's other tasks running beside it takes past the 5 s default. A seed is one
// child process, so a budget this size is the whole of its cost, not a wait for something stuck.
const seedRunBudgetMs = 20_000;
// The child is killed at its budget, so a slow seed fails the test instead of outliving it: an
// orphaned child wrote Node's compile cache into node_modules as it exited, after the run, and
// piece-check's worktree removal failed on the folder it was writing to. The test gets a little more
// time than the child, so the kill and its exit event land inside the test.
const seedTestBudgetMs = seedRunBudgetMs + 5_000;

// Runs `node src/seed.ts` the way `pnpm seed` does: varlock through the preload alone. The child
// leads a process group of its own, and the whole group is killed at the budget: the preload's
// `varlock load` runs as a grandchild, and killing only the child would leave it running.
const seedRun = async (env: Record<string, string | undefined>) => {
	const child = spawn(
		"node",
		["--import", "varlock/auto-load", "src/seed.ts"],
		{
			detached: true,
			env: childEnvCreate(env),
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	const kill = setTimeout(() => {
		if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
	}, seedRunBudgetMs);
	let output = "";
	child.stdout.on("data", (chunk) => {
		output += String(chunk);
	});
	child.stderr.on("data", (chunk) => {
		output += String(chunk);
	});
	const [code, signal] = await once(child, "exit");
	clearTimeout(kill);
	return { code, output, signal };
};

describe("src/seed.ts", () => {
	it.concurrent(
		"refuses to run in production",
		async () => {
			const { code, output, signal } = await seedRun({
				APP_ENV: "production",
				AUTHN_AUDIENCE: "app",
				AUTHN_CLIENT_ID: "app",
				AUTHN_CLIENT_SECRET: "not-a-real-secret",
				AUTHN_ISSUER_URL: "https://issuer.example.com",
				AUTHN_SECRET: "a-production-secret-not-the-committed-dev-one",
				CACHE_URL: "rediss://cache.example.com",
				DATABASE_URL: "postgres://db.example.com/app?sslmode=require",
				// Every infisical() item is set here, so varlock never asks Infisical and needs no identity for it.
				INFISICAL_CLIENT_SECRET: undefined,
			});
			expect(signal, "killed at the budget").toBeNull();
			expect(code).toBe(1);
			expect(output).toContain(
				"Seeds run only in development and test: APP_ENV is production",
			);
		},
		seedTestBudgetMs,
	);

	it.concurrent(
		"leaves a memory database to the server and exits 0",
		async () => {
			const { code, output, signal } = await seedRun({
				APP_ENV: "development",
				CACHE_URL: "memory://",
				DATABASE_URL: "memory://",
				LOG_LEVEL: "info",
			});
			expect(signal, "killed at the budget").toBeNull();
			expect(code).toBe(0);
			expect(output).toContain("memory database: the Server seeds itself");
		},
		seedTestBudgetMs,
	);
});
