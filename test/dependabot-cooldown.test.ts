import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// .github/dependabot.yml: a new release waits 7 days before an update PR opens, so a bad release
// is yanked before it reaches main. Every ecosystem entry carries the cooldown.
const config = readFileSync(
	new URL("../.github/dependabot.yml", import.meta.url),
	"utf8",
);

const entriesWithoutCooldown = (text: string): number =>
	text
		.split(/\n {2}- package-ecosystem: /)
		.slice(1)
		.filter(
			(entry) =>
				!/cooldown:\s*\n\s*default-days: (?:[7-9]|\d{2,})\b/.test(entry),
		).length;

describe("dependabot cooldown", () => {
	it("counts an entry with no cooldown", () => {
		expect(
			entriesWithoutCooldown(
				"updates:\n  - package-ecosystem: npm\n  - package-ecosystem: pip\n    cooldown:\n      default-days: 7\n",
			),
		).toBe(1);
	});

	it("gives every ecosystem a cooldown of at least 7 days", () => {
		expect(entriesWithoutCooldown(config)).toBe(0);
	});
});
