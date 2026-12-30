import type { LoggerErr } from "@n8io/baseline-logger/err-serialize";
import { describe, expect, it } from "vitest";
import { errorTrackingExceptionsCreate } from "./error-tracking-exceptions.ts";

const stack = "Error\n    at fn (/app/file.js:1:2)";

describe("errorTrackingExceptionsCreate", () => {
	it("lists the innermost cause first and marks only the outermost handled", () => {
		const err: LoggerErr = {
			cause: { stack, type: "TypeError" },
			stack,
			type: "Error",
		};

		const out = errorTrackingExceptionsCreate(err);

		expect(out.map((e) => e.type)).toEqual(["TypeError", "Error"]);
		expect(out.map((e) => e.mechanism)).toEqual([
			undefined,
			{ handled: true, type: "generic" },
		]);
		expect(out[0]?.stacktrace?.frames?.at(-1)?.function).toBe("fn");
	});

	it("says what the log said and the code for the error, and the code for each of its causes", () => {
		const err: LoggerErr = {
			cause: { cause: { type: "TypeError" }, code: "57P01", type: "Error" },
			code: "ECONNREFUSED",
			type: "Error",
		};

		const values = (message?: string) =>
			errorTrackingExceptionsCreate(err, message).map((e) => e.value);

		expect(values("Store failed; serving without")).toEqual([
			undefined,
			"57P01",
			"Store failed; serving without (ECONNREFUSED)",
		]);
		expect(values()).toEqual([undefined, "57P01", "ECONNREFUSED"]);
	});

	it("gives no frames when there is no stack", () => {
		const out = errorTrackingExceptionsCreate({ type: "Error" });

		expect(out).toEqual([
			{
				mechanism: { handled: true, type: "generic" },
				stacktrace: { frames: [] },
				type: "Error",
			},
		]);
	});
});
