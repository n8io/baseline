import { describe, expect, it } from "vitest";
import { queueScheduleEnvName } from "./queue-schedule.ts";

describe("queueScheduleEnvName", () => {
	it("uppercases the name and turns . and - into _", () => {
		expect(queueScheduleEnvName("foo.stale-archive")).toBe(
			"SCHEDULE_FOO_STALE_ARCHIVE",
		);
	});
});
