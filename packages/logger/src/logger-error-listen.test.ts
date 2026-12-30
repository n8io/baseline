import { spawnSync } from "node:child_process";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { loggerErrorListen } from "./logger-error-listen.ts";
import { loggerOptionsCreate } from "./logger-options.ts";

const loggerSilentCreate = (level = "trace") =>
	pino(loggerOptionsCreate(level), { write: () => undefined });

describe("loggerErrorListen", () => {
	it("hears each err logged at error or fatal, in either call shape", () => {
		const logger = loggerSilentCreate();
		const heard: unknown[] = [];
		const stop = loggerErrorListen((error) => heard.push(error));
		const first = new Error("first");
		const second = new TypeError("second");

		logger.error(
			{ err: first },
			"Postgres idle client error; the pool drops that connection and opens a new one on demand",
		);
		logger.fatal(second);
		stop();

		expect(heard).toEqual([first, second]);
	});

	it("hears the log message beside the error, and never the error's own", () => {
		const logger = loggerSilentCreate();
		const heard: unknown[] = [];
		const stop = loggerErrorListen((_error, message) => heard.push(message));

		logger.error({ err: new Error("first") }, "Store failed; serving without");
		logger.error(new Error("second"), "Boot failed; exiting");
		logger.error({ err: new Error("third") });
		stop();

		expect(heard).toEqual([
			"Store failed; serving without",
			"Boot failed; exiting",
			undefined,
		]);
	});

	it("does not hear a warning, a call with no err, or anything after stop", () => {
		const logger = loggerSilentCreate();
		const heard: unknown[] = [];
		const stop = loggerErrorListen((error) => heard.push(error));

		logger.warn({ err: new Error("warned") });
		logger.error("Resource still open at the deadline");
		stop();
		logger.error({ err: new Error("after stop") });

		expect(heard).toEqual([]);
	});

	it("still logs when a listener throws, and calls the other listeners", () => {
		const lines: string[] = [];
		const logger = pino(loggerOptionsCreate("info"), {
			write: (line: string) => lines.push(line),
		});
		const heard: unknown[] = [];
		const stops = [
			loggerErrorListen(() => {
				throw new Error("listener failed");
			}),
			loggerErrorListen((error) => heard.push(error)),
		];
		const error = new Error("boom");

		logger.error({ err: error });
		for (const stop of stops) stop();

		expect(heard).toEqual([error]);
		expect(lines).toHaveLength(1);
	});

	it("does not hear an error a listener logs while it runs", () => {
		const logger = loggerSilentCreate();
		const heard: unknown[] = [];
		const first = new Error("first");
		const stop = loggerErrorListen((error) => {
			heard.push(error);
			logger.error({ err: new Error("logged by the listener") });
		});

		logger.error({ err: first });
		stop();

		expect(heard).toEqual([first]);
	});

	it("registers on the shared global key, so another copy of the Package hears it too", () => {
		const listener = () => undefined;
		const stop = loggerErrorListen(listener);

		const registry: unknown = Reflect.get(
			globalThis,
			Symbol.for("@n8io/baseline-logger.errorListeners"),
		);
		expect(registry instanceof Set && registry.has(listener)).toBe(true);
		stop();
	});

	it("logs a null first argument without hearing anything", () => {
		const logger = loggerSilentCreate();
		const heard: unknown[] = [];
		const stop = loggerErrorListen((error) => heard.push(error));

		expect(() => Reflect.apply(logger.error, logger, [null])).not.toThrow();
		stop();

		expect(heard).toEqual([]);
	});

	it("hears an error only when the call gives no msg, under err or error", () => {
		const logger = loggerSilentCreate();
		const heard: unknown[] = [];
		const stop = loggerErrorListen((error) => heard.push(error));
		const viaError = new RangeError("via error");

		logger.error({ error: viaError });
		logger.error({ error: new Error("with msg"), msg: "kept" });
		logger.error({ err: new Error("with msg"), msg: "kept" });
		logger.error({ error: "not an error" });
		stop();

		expect(heard).toEqual([viaError]);
	});

	it("shares one registry between two copies of the module", () => {
		const copyUrl = (copy: string): string => {
			const url = new URL("./logger-error-listen.ts", import.meta.url);
			url.search = new URLSearchParams({ copy }).toString();
			return url.href;
		};
		const script = `const a = await import(${JSON.stringify(copyUrl("a"))}); const b = await import(${JSON.stringify(copyUrl("b"))}); const l = () => undefined; a.loggerErrorListen(l); process.stdout.write(String(a.loggerErrorListenRegistry !== b.loggerErrorListenRegistry) + String(b.loggerErrorListenRegistry.has(l)));`;
		const result = spawnSync(
			process.execPath,
			["--input-type=module", "-e", script],
			{ encoding: "utf8" },
		);

		expect(result.stderr).toBe("");
		expect(result.stdout).toBe("falsetrue");
	});
});
