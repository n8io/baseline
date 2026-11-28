import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import { liveHubMemoryCreate } from "./index.ts";
import { liveHubContract } from "./live-hub.contract.ts";
import { liveLoggerDefault } from "./live-logger-default.ts";

liveHubContract(async () => liveHubMemoryCreate());

describe("liveHubMemoryCreate", () => {
	it("sends to a channel nobody listens on without a failure", async () => {
		using warn = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "warn",
		});
		await using liveHub = liveHubMemoryCreate();

		await liveHub.send("foo", { id: "foo_1", type: "foo.updated" });

		expect(warn.calls).toEqual([]);
	});
});
