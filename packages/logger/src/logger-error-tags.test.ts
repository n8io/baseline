import { pino } from "pino";
import { describe, expect, it, onTestFinished } from "vitest";
import { loggerErrorListen } from "./logger-error-listen.ts";
import { loggerErrorTagsGet } from "./logger-error-tags.ts";
import { loggerOptionsCreate } from "./logger-options.ts";

const logger = pino(loggerOptionsCreate("trace"), { write: () => undefined });

// The tags a listener reads while each error is logged.
const heardCreate = (): unknown[] => {
	const heard: unknown[] = [];
	onTestFinished(loggerErrorListen(() => heard.push(loggerErrorTagsGet())));
	return heard;
};

describe("loggerErrorTagsGet", () => {
	it("gives a listener the queue and Schedule names of the error's log call, and no other field", () => {
		const heard = heardCreate();

		logger.error(
			{
				err: new Error("x"),
				key: "canary@example.com",
				queue: "invoice.created-send.dead",
				schedule: "invoice-archive",
			},
			"Job failed; will retry",
		);

		expect(heard).toEqual([
			{ queue: "invoice.created-send.dead", schedule: "invoice-archive" },
		]);
	});

	it("drops a name that is not an identifier", () => {
		const heard = heardCreate();

		logger.error(
			{ err: new Error("x"), queue: "canary@example.com", schedule: 7 },
			"Job failed; will retry",
		);

		expect(heard).toEqual([{}]);
	});

	it("gives nothing outside a log call", () => {
		heardCreate();

		logger.error({ err: new Error("x"), queue: "invoices" }, "Job failed");

		expect(loggerErrorTagsGet()).toEqual({});
	});
});
