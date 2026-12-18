import { spawnSync } from "node:child_process";
import { pino } from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { loggerCreate } from "./logger.ts";
import { loggerOptionsCreate } from "./logger-options.ts";

const canary = "canary@example.com";

const loggerCapture = () => {
	const lines: Record<string, unknown>[] = [];
	const stream = {
		write: (line: string) => {
			const parsed: Record<string, unknown> = JSON.parse(line);
			lines.push(parsed);
		},
	};
	return { lines, logger: pino(loggerOptionsCreate("info"), stream) };
};

const loggerModuleUrl = new URL("./logger.ts", import.meta.url).href;

/** Imports the real logger module in a fresh Node process whose LOG_LEVEL is `level` (unset when undefined). */
const loggerImport = (level: string | undefined) => {
	const env = { ...process.env };
	delete env["LOG_LEVEL"];
	if (level !== undefined) env["LOG_LEVEL"] = level;
	const result = spawnSync(
		process.execPath,
		[
			"--input-type=module",
			"-e",
			`import(${JSON.stringify(loggerModuleUrl)}).then((m) => { let created; try { created = m.loggerCreate().level; } catch (e) { created = e.name + ": " + e.message; } process.stdout.write(created); }, (e) => { process.stderr.write(e.name + ": " + e.message); process.exit(1); });`,
		],
		{ encoding: "utf8", env },
	);
	return {
		status: result.status,
		stdout: result.stdout,
		stderr: result.stderr,
	};
};

const levelOriginal = process.env["LOG_LEVEL"];

const levelSet = (level: string | undefined): void => {
	if (level === undefined) delete process.env["LOG_LEVEL"];
	else process.env["LOG_LEVEL"] = level;
};

afterEach(() => {
	levelSet(levelOriginal);
});

describe("logger", () => {
	it("loggerCreate reads LOG_LEVEL when no level is given, else info", () => {
		levelSet("warn");
		expect(loggerCreate().level).toBe("warn");

		levelSet("");
		expect(loggerCreate().level).toBe("info");

		levelSet(undefined);
		expect(loggerCreate().level).toBe("info");
	});

	it("reads its level from LOG_LEVEL", () => {
		expect(loggerImport("silent").stdout).toBe("silent");
	});

	it("defaults to info when LOG_LEVEL is unset or empty", () => {
		expect(loggerImport(undefined).stdout).toBe("info");
		expect(loggerImport("").stdout).toBe("info");
	});

	it("imports without throwing when LOG_LEVEL is not a level, and loggerCreate throws a clear error", () => {
		const result = loggerImport("verbose");

		expect(result.status).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toBe(
			'TypeError: LOG_LEVEL must be one of fatal, error, warn, info, debug, trace, silent, found "verbose"',
		);
	});

	it("loggerCreate takes its level from the options over LOG_LEVEL", () => {
		expect(loggerCreate({ level: "debug" }).level).toBe("debug");
		expect(() => loggerCreate({ level: "verbose" })).toThrow(
			'LOG_LEVEL must be one of fatal, error, warn, info, debug, trace, silent, found "verbose"',
		);
	});

	it("logs an error with its class name as msg, never its message", () => {
		const { lines, logger } = loggerCapture();
		logger.error(new TypeError(canary));
		logger.error({ err: new RangeError(canary), route: "GET /foos" });

		expect(lines.map((line) => line["msg"])).toEqual([
			"TypeError",
			"RangeError",
		]);
		expect(lines[0]?.["err"]).toMatchObject({ type: "TypeError" });
		expect(lines[1]).toMatchObject({ route: "GET /foos" });
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it("redacts credentials in bindings and mixin output", () => {
		const lines: Record<string, unknown>[] = [];
		const stream = {
			write: (line: string) => {
				lines.push(JSON.parse(line));
			},
		};
		const logger = pino(
			{
				...loggerOptionsCreate("info"),
				base: {
					password: canary,
					req: { headers: { authorization: canary } },
				},
				mixin: () => ({ ctx: { apiKey: canary }, sessionToken: canary }),
			},
			stream,
		);
		logger.info("hello");

		expect(lines[0]).toMatchObject({
			password: "[Redacted]",
			req: { headers: { authorization: "[Redacted]" } },
			ctx: { apiKey: "[Redacted]" },
			sessionToken: "[Redacted]",
		});
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it("redacts credentials inside Headers, Map and class instances", () => {
		class Req {
			authorization = canary;
			url = "/foos";
		}
		const { lines, logger } = loggerCapture();
		logger.info({
			headers: new Headers({ authorization: canary, accept: "json" }),
			map: new Map([["cookie", canary]]),
			req: new Req(),
			list: [new Map([["token", canary]])],
		});

		expect(lines[0]).toMatchObject({
			headers: { authorization: "[Redacted]", accept: "json" },
			map: { cookie: "[Redacted]" },
			req: { authorization: "[Redacted]", url: "/foos" },
			list: [{ token: "[Redacted]" }],
		});
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it("keeps a message the caller gives", () => {
		const { lines, logger } = loggerCapture();
		logger.error({ err: new Error(canary) }, "request failed");
		logger.error({ err: new Error(canary), msg: "query failed" });

		expect(lines.map((line) => line["msg"])).toEqual([
			"request failed",
			"query failed",
		]);
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it("redacts credentials at the top level and in headers", () => {
		const { lines, logger } = loggerCapture();
		logger.info({
			accessToken: canary,
			req: { headers: { authorization: canary, cookie: canary } },
			res: { headers: { "set-cookie": canary } },
			session: { refresh_token: canary },
		});

		expect(lines[0]).toMatchObject({
			accessToken: "[Redacted]",
			req: { headers: { authorization: "[Redacted]", cookie: "[Redacted]" } },
			res: { headers: { "set-cookie": "[Redacted]" } },
			session: { refresh_token: "[Redacted]" },
		});
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it.each([
		"accessToken",
		"access_token",
		"apiKey",
		"api_key",
		"authorization",
		"clientSecret",
		"client_secret",
		"connectionString",
		"cookie",
		"databaseUrl",
		"dsn",
		"idToken",
		"id_token",
		"password",
		"refreshToken",
		"refresh_token",
		"secret",
		"set-cookie",
		"token",
		"x-api-key",
	])("redacts %s at the top level, one level down and in headers", (field) => {
		const { lines, logger } = loggerCapture();
		logger.info({
			[field]: canary,
			one: { [field]: canary },
			two: { headers: { [field]: canary } },
			three: { deep: { headers: { [field]: canary } } },
		});

		expect(lines[0]).toMatchObject({
			[field]: "[Redacted]",
			one: { [field]: "[Redacted]" },
			two: { headers: { [field]: "[Redacted]" } },
			three: { deep: { headers: { [field]: "[Redacted]" } } },
		});
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it.each([
		"Authorization",
		"COOKIE",
		"Set-Cookie",
		"X-API-Key",
		"AccessToken",
		"PASSWORD",
		"Api-Key",
		"bearerToken",
		"sessionToken",
		"clientSecret",
		"webhook_secret",
	])("redacts %s whatever its case", (field) => {
		const { lines, logger } = loggerCapture();
		logger.info({
			[field]: canary,
			req: { headers: { [field]: canary } },
		});

		expect(lines[0]).toMatchObject({
			[field]: "[Redacted]",
			req: { headers: { [field]: "[Redacted]" } },
		});
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it("keeps a field that only looks near a credential", () => {
		const { lines, logger } = loggerCapture();
		logger.info({ tokenCount: 3, route: "GET /foos" });

		expect(lines[0]).toMatchObject({ route: "GET /foos", tokenCount: 3 });
	});

	it.each(["error", "cause", "e", "exception"])(
		"serialises an Error under the %s key without its message",
		(key) => {
			const { lines, logger } = loggerCapture();
			logger.info(
				{ [key]: new TypeError(canary), route: "GET /foos" },
				"failed",
			);

			expect(lines[0]?.[key]).toMatchObject({ type: "TypeError" });
			expect(JSON.stringify(lines)).not.toContain(canary);
		},
	);

	it("serialises an Error one level down", () => {
		const { lines, logger } = loggerCapture();
		logger.info({ result: { error: new RangeError(canary) } }, "failed");

		expect(lines[0]).toMatchObject({
			result: { error: { type: "RangeError" } },
		});
		expect(JSON.stringify(lines)).not.toContain(canary);
	});
});
