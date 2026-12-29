import { describe, expect, it } from "vitest";
import {
	type CiWatchCheck,
	ciWatch,
	ciWatchLineWrite,
	ciWatchStateRead,
} from "../scripts/ci-watch.ts";

const check = (
	name: string,
	status: string,
	conclusion: string | null,
): CiWatchCheck => ({ conclusion, name, status });

describe("ci-watch", () => {
	it("is green only when every check passed or was skipped", () => {
		expect(
			ciWatchStateRead([
				check("a", "completed", "success"),
				check("b", "completed", "skipped"),
			]),
		).toBe("green");
		expect(
			ciWatchStateRead([
				check("a", "completed", "success"),
				check("b", "in_progress", null),
			]),
		).toBe("pending");
		expect(ciWatchStateRead([])).toBe("pending");
	});

	it("is red at once for a failed or cancelled check", () => {
		for (const conclusion of ["failure", "cancelled", "timed_out"]) {
			expect(
				ciWatchStateRead([
					check("a", "completed", conclusion),
					check("b", "queued", null),
				]),
			).toBe("red");
		}
	});

	it("names the failed checks in its status line", () => {
		expect(
			ciWatchLineWrite([
				check("a", "completed", "success"),
				check("b", "in_progress", null),
				check("c", "completed", "cancelled"),
			]),
		).toBe("red: 1 passed, 1 running, 1 failed [c (cancelled)]");
	});

	it("exits red for a cancelled check", async () => {
		const code = await ciWatch({
			api: async (path) =>
				path.includes("/pulls/")
					? { head: { sha: "abc" } }
					: { check_runs: [check("integration", "completed", "cancelled")] },
			every: 0,
			pull: 5,
			repo: "o/r",
			write: () => {},
		});
		expect(code).toBe(1);
	});
});
