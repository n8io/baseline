import { describe, expect, it } from "vitest";
import { type Logger, loggerCreate } from "./logger.ts";
import { loggerTestRecord } from "./logger-test-record.ts";

// Replaces the logger's error method with one that keeps what it was given, and returns that list.
const errorHeard = (logger: Logger): unknown[] => {
	const heard: unknown[] = [];
	Reflect.set(logger, "error", (...args: unknown[]) => {
		heard.push(args);
	});
	return heard;
};

describe("loggerTestRecord", () => {
	it("records the calls of one method and keeps them off the real method", () => {
		const logger = loggerCreate({ level: "silent" });
		const original = logger.warn;

		using warn = loggerTestRecord({ logger, method: "warn" });
		logger.warn({ id: 1 }, "first");
		logger.warn("second");

		expect(warn.calls).toEqual([[{ id: 1 }, "first"], ["second"]]);
		expect(logger.warn).not.toBe(original);
	});

	it("leaves the other methods alone", () => {
		const logger = loggerCreate({ level: "silent" });
		const { error } = logger;

		using _warn = loggerTestRecord({ logger, method: "warn" });

		expect(logger.error).toBe(error);
	});

	it("puts the real method back when the block ends", () => {
		const logger = loggerCreate({ level: "silent" });
		const original = logger.error;

		{
			using _error = loggerTestRecord({ logger, method: "error" });
		}

		expect(logger.error).toBe(original);
	});

	it("puts the real method back when the block throws", () => {
		const logger = loggerCreate({ level: "silent" });
		const original = logger.info;

		expect(() => {
			using _info = loggerTestRecord({ logger, method: "info" });
			throw new Error("boom");
		}).toThrow("boom");
		expect(logger.info).toBe(original);
	});

	it.each([
		["not given", {}],
		["null", { callThrough: null }],
		["false", { callThrough: false }],
	])("does not call through when callThrough is %s", (_, extra) => {
		const logger = loggerCreate({ level: "silent" });
		const heard = errorHeard(logger);

		using error = loggerTestRecord({ ...extra, logger, method: "error" });
		logger.error("quiet");

		expect(error.calls).toEqual([["quiet"]]);
		expect(heard).toEqual([]);
	});

	it("calls the real method with the same arguments when callThrough is true", () => {
		const logger = loggerCreate({ level: "silent" });
		const heard = errorHeard(logger);

		using error = loggerTestRecord({
			callThrough: true,
			logger,
			method: "error",
		});
		logger.error({ id: 2 }, "loud");

		expect(error.calls).toEqual([[{ id: 2 }, "loud"]]);
		expect(heard).toEqual([[{ id: 2 }, "loud"]]);
	});
});
