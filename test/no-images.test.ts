import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Evidence for a change goes in the pull request, never in git. These directories hold real assets.
const allowedDirs: string[] = [];
const imagePattern = /\.(png|jpe?g|gif|webp|mp4|webm|mov)$/i;

describe("no screenshots in source control", () => {
	it("tracks no image or video outside the allowed asset directories", () => {
		const tracked = execFileSync("git", ["ls-files", "-z"], {
			encoding: "utf8",
			maxBuffer: 1 << 28,
		})
			.split("\0")
			.filter(Boolean);
		expect(
			tracked.filter(
				(path) =>
					imagePattern.test(path) &&
					!allowedDirs.some((dir) => path.startsWith(dir)),
			),
		).toEqual([]);
	});
});
