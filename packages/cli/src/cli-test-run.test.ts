import { stat } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import {
	cliTestEnvIsRead,
	cliTestInProcessRun,
	cliTestRunCreate,
	cliTestUrl,
} from "./cli-test-run.ts";

const names = [
	"ACME_APP_TOKEN",
	"ACME_APP_URL",
	"CLI_TEST_SERVERS",
	"XDG_CONFIG_HOME",
] as const;
const saved = names.map((name) => [name, process.env[name]] as const);

afterEach(() => {
	for (const [name, value] of saved) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
});

describe("cliTestEnvIsRead", () => {
	it("names the env the fixture CLI reads, and no other", () => {
		expect(
			[
				"ACME_APP_URL",
				"CLI_TEST_SERVERS",
				"XDG_CONFIG_HOME",
				"PATH",
				"HOME",
				"CLI_TEST_SERVERS_X",
				"OTHER_ACME_APP_URL",
			].filter(cliTestEnvIsRead),
		).toEqual(["ACME_APP_URL", "CLI_TEST_SERVERS", "XDG_CONFIG_HOME"]);
	});
});

describe("cliTestInProcessRun", () => {
	it("hides the CLI env this process has, applies the run's, and puts both back", async () => {
		process.env["ACME_APP_TOKEN"] = "outer";
		process.env["CLI_TEST_SERVERS"] = "outer";
		delete process.env["ACME_APP_URL"];
		const envBefore = { ...process.env };
		const run = await cliTestInProcessRun(["foo", "get", "--id", "1"], {
			ACME_APP_URL: cliTestUrl,
			XDG_CONFIG_HOME: "/nowhere",
		});
		// No token: the outer ACME_APP_TOKEN was hidden from the run.
		expect(JSON.parse(run.stdout).args[1]).toEqual({ baseUrl: cliTestUrl });
		expect(process.env).toEqual(envBefore);
	});

	it("reads the environments from the run's CLI_TEST_SERVERS", async () => {
		const run = await cliTestInProcessRun(["foo", "get", "--id", "1"], {
			ACME_APP_ENV: "local",
			CLI_TEST_SERVERS: JSON.stringify([
				{ description: "local", url: "http://127.0.0.1:2" },
			]),
		});
		expect(JSON.parse(run.stdout).args[1]).toEqual({
			baseUrl: "http://127.0.0.1:2",
		});
	});

	it("returns the code and every write, and puts back stdout, stderr and the exit code", async () => {
		const { write: outWrite } = process.stdout;
		const { write: errWrite } = process.stderr;
		const codeBefore = process.exitCode;
		const run = await cliTestInProcessRun(["foo", "get"], {});
		expect(run.code).toBe(1);
		expect(run.stdout).toBe("");
		expect(run.stderr).toMatch(/^error: required option '--id <value>'/);
		const help = await cliTestInProcessRun(["foo", "--help"], {});
		expect(help.code).toBe(0);
		expect(help.stdout).toMatch(/^Usage: acme-app foo/);
		expect(help.stdout).not.toContain("Stryker");
		expect(process.stdout.write).toBe(outWrite);
		expect(process.stderr.write).toBe(errWrite);
		expect(process.exitCode).toBe(codeBefore);
	});

	it("runs one at a time, so runs started together keep their own env and output", async () => {
		const urls = ["http://127.0.0.1:3", "http://127.0.0.1:4"];
		const runs = await Promise.all(
			urls.map((url) =>
				cliTestInProcessRun(["foo", "get", "--id", "1"], { ACME_APP_URL: url }),
			),
		);
		expect(runs.map((run) => JSON.parse(run.stdout).args[1].baseUrl)).toEqual(
			urls,
		);
	});
});

describe("cliTestRunCreate", () => {
	let config = "";

	describe("a file's runs", () => {
		const cli = cliTestRunCreate();

		it("make a config directory before all, and run the fixture CLI", async () => {
			config = cli.config;
			expect((await stat(config)).isDirectory()).toBe(true);
			const run = await cli.run(["foo", "get", "--id", "1"], {
				env: { ACME_APP_URL: cliTestUrl },
			});
			expect(run.code).toBe(0);
		});
	});

	it("removes the config directory after all", async () => {
		expect(config).not.toBe("");
		await expect(stat(config)).rejects.toMatchObject({ code: "ENOENT" });
	});
});
