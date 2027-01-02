// Template script: part of the agent workflow every Project starts with.
// A Template upgrade brings a whole release into a Project, so its size is the Template's, not a change a
// reviewer can split: the pull request has no limit when it moves `.template.json`'s `release` forward.
// glossary-check skips the same pull request.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// No dependencies on purpose: the job runs this file before any `pnpm install`, so it reads
// `major.minor.patch` itself (a prerelease or anything else is not a release to compare).
const partsRead = (release: string): number[] | null => {
	const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(release);
	return match === null ? null : [match[1], match[2], match[3]].map(Number);
};

const releaseRead = (text: string | null): string | null => {
	if (text === null) return null;
	try {
		const parsed: unknown = JSON.parse(text);
		if (typeof parsed !== "object" || parsed === null) return null;
		const release = (parsed as { release?: unknown }).release;
		return typeof release === "string" ? release : null;
	} catch {
		return null;
	}
};

/** True when `.template.json` names a newer release after than before; an unreadable or missing file is false. */
export const prSizeUpgradeReleaseIsNewer = ({
	after,
	before,
}: {
	after: string | null;
	before: string | null;
}): boolean => {
	const from = releaseRead(before);
	const to = releaseRead(after);
	if (from === null || to === null) return false;
	const fromParts = partsRead(from);
	const toParts = partsRead(to);
	if (fromParts === null || toParts === null) return false;
	for (const [index, part] of toParts.entries()) {
		const was = fromParts[index] ?? 0;
		if (part !== was) return part > was;
	}
	return false;
};

const baseTextRead = (base: string): string | null => {
	try {
		return execFileSync("git", ["show", `${base}:.template.json`], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
	} catch {
		return null;
	}
};

const headTextRead = (): string | null => {
	try {
		return readFileSync(".template.json", "utf8");
	} catch {
		return null;
	}
};

/** True when this branch moves `.template.json`'s release to a newer one than `base` names. */
export const prSizeUpgradeHasNewRelease = (base: string): boolean =>
	prSizeUpgradeReleaseIsNewer({
		after: headTextRead(),
		before: baseTextRead(base),
	});
