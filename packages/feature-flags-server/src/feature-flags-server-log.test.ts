import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import {
	featureFlagsServerLogFallback,
	featureFlagsServerLogRecovered,
} from "./feature-flags-server-log.ts";
import { featureFlagsServerLoggerDefault } from "./feature-flags-server-logger-default.ts";

describe("feature-flags server log", () => {
	it("logs a fallback at warn with the flag, its key and why", () => {
		using warns = loggerTestRecord({
			logger: featureFlagsServerLoggerDefault(),
			method: "warn",
		});
		featureFlagsServerLogFallback({
			flag: "itemLimit",
			key: "item-limit",
			reason: "notFound",
		});
		expect(warns.calls).toEqual([
			[
				{ flag: "itemLimit", key: "item-limit", reason: "notFound" },
				"Feature flag evaluation failed; the flag serves its default",
			],
		]);
	});

	it("logs at info that the flag service answers again", () => {
		using infos = loggerTestRecord({
			logger: featureFlagsServerLoggerDefault(),
			method: "info",
		});
		featureFlagsServerLogRecovered();
		expect(infos.calls).toEqual([["Feature flag service answers again"]]);
	});
});
