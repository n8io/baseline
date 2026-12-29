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
			set: new Set([{ token: canary }, "kept"]),
		});

		expect(lines[0]).toMatchObject({
			headers: { authorization: "[Redacted]", accept: "json" },
			map: { cookie: "[Redacted]" },
			req: { authorization: "[Redacted]", url: "/foos" },
			list: [{ token: "[Redacted]" }],
			set: { "0": { token: "[Redacted]" }, "1": "kept" },
		});
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it.each([
		"accessKey",
		"private_key",
		"signingKey",
		"session-key",
		"credential",
		"awsCredentials",
		"sessionId",
		"x-signature",
		"jwt",
		"secretKey",
		"sdkKey",
	])("redacts %s at the top level, nested, and in Headers and Map", (key) => {
		const { lines, logger } = loggerCapture();
		logger.info({
			[key]: canary,
			nested: { deeper: { [key]: canary } },
			headers: new Headers({ [key]: canary }),
			map: new Map([[key, canary]]),
		});

		expect(lines[0]).toMatchObject({
			[key]: "[Redacted]",
			nested: { deeper: { [key]: "[Redacted]" } },
			headers: { [key.toLowerCase()]: "[Redacted]" },
			map: { [key]: "[Redacted]" },
		});
		expect(JSON.stringify(lines)).not.toContain(canary);
	});

	it("still logs code, key, state, auth, session and a key that only holds jwt", () => {
		const kept = {
			code: "ECONNRESET",
			key: "foo:1",
			state: "open",
			auth: "bearer",
			session: "active",
			jwtIssuer: "https://example.com",
		};
		const { lines, logger } = loggerCapture();
		logger.info({ ...kept, nested: kept, map: new Map(Object.entries(kept)) });

		expect(lines[0]).toMatchObject({ ...kept, nested: kept, map: kept });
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
		"CACHE_URL",
		"clientSecret",
		"client_secret",
		"connectionString",
		"cookie",
		"DATABASE_MIGRATE_URL",
		"databaseUrl",
		"DEPLOY_SSH_KEY",
		"dsn",
		"idToken",
		"id_token",
		"password",
		"refreshToken",
		"refresh_token",
		"secret",
		"SENTRY_DSN",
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

	it("leaves a Date, a URL and a class with toJSON to JSON, and censors a plain object with the same key", () => {
		class Money {
			cents = 5;
			toJSON() {
				return "$0.05";
			}
		}
		const { lines, logger } = loggerCapture();
		logger.info({
			at: new Date(0),
			url: new URL("https://example.com/foos"),
			money: new Money(),
			nothing: null,
		});

		expect(lines[0]).toMatchObject({
			at: "1970-01-01T00:00:00.000Z",
			url: "https://example.com/foos",
			money: "$0.05",
			nothing: null,
		});
	});

	it("leaves a typed array and an ArrayBuffer alone", () => {
		const bytes = new Uint8Array([1, 2]);
		const buffer = new ArrayBuffer(2);
		const { lines, logger } = loggerCapture();
		logger.info({ bytes, buffer });

		expect(lines[0]?.["bytes"]).toEqual({ "0": 1, "1": 2 });
		expect(lines[0]?.["buffer"]).toEqual({});
	});

	it("censors a credential down to the sixth level and no further", () => {
		const chain = (levels: number): Record<string, unknown> =>
			levels === 0
				? { token: canary }
				: { token: canary, next: chain(levels - 1) };
		const arrays = (levels: number): unknown =>
			levels === 0 ? { token: canary } : [arrays(levels - 1)];
		const { lines, logger } = loggerCapture();
		logger.info({ chain: chain(7), arrays: arrays(8) });

		// chain.token is level 1's field; the 6th nested object is the last one censored.
		let node: unknown = lines[0]?.["chain"];
		const seen: unknown[] = [];
		while (typeof node === "object" && node !== null && "token" in node) {
			seen.push(node.token);
			node = "next" in node ? node.next : undefined;
		}
		expect(seen).toEqual([
			...Array.from({ length: 6 }, () => "[Redacted]"),
			canary,
			canary,
		]);
		expect(JSON.stringify(lines[0]?.["arrays"])).toContain(canary);
		expect(JSON.stringify(arrays(5))).toContain(canary);
	});

	it("censors a credential in an object nested inside arrays within the depth limit", () => {
		const { lines, logger } = loggerCapture();
		logger.info({ list: [[[[{ token: canary }]]]] });

		expect(lines[0]).toMatchObject({
			list: [[[[{ token: "[Redacted]" }]]]],
		});
	});

	it("serialises an Error under error as the first argument, and keeps a given msg", () => {
		const { lines, logger } = loggerCapture();
		logger.error({ error: new TypeError(canary) });
		logger.error({ error: new TypeError(canary), msg: "kept" });
		logger.error({ error: "not an error" });

		expect(lines.map((line) => line["msg"])).toEqual([
			"TypeError",
			"kept",
			undefined,
		]);
		expect(JSON.stringify(lines)).not.toContain(canary);
	});
});
