import { expect, it } from "vitest";
import { packagesLoggingProblems } from "../scripts/packages-logging-problems.ts";
import { packagesLoggingSourcesRead } from "../scripts/packages-logging-sources-read.ts";

const one = (source: string, file = "demo/src/demo.ts") =>
	packagesLoggingProblems([{ file, source }]).filter((problem) =>
		problem.includes("demo/"),
	);

it("finds no problem in any Package's logs", () => {
	expect(packagesLoggingProblems(packagesLoggingSourcesRead())).toEqual([]);
});

it("flags info outside the allowlist, an error without err, a URL and a message with no next step", () => {
	expect(one('logger().info("up");')[0]).toContain("demo/src/demo.ts:info");
	expect(one('logger().error({ id }, "Failed; stops");')[0]).toContain(
		"no err",
	);
	expect(one('logger().warn({ databaseUrl }, "Bad; moves on");')[0]).toContain(
		"URL",
	);
	expect(one('logger().warn({ err }, "Store failed");')[0]).toContain(
		"what happened; what the system does next",
	);
	expect(
		one('logger().warn({ err }, "Store failed; serving without it");'),
	).toEqual([]);
});

it("ends a call at its balanced paren, so a semicolon in a message does not hide a field", () => {
	expect(
		one('logger().warn({ url }, "Request failed; answered 500");')[0],
	).toContain("URL");
});
