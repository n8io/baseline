// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The risk tier a pull request body names must not be lower than the tier its changed paths compute, and a High
// change also says why it is safe. Each failure says what to write.
import { prSectionRead } from "./pr-section-read.ts";
import { prTierOf, prTierOfPath, prTierOfRank } from "./pr-tier-of.ts";
import type { PrTier } from "./pr-tier-rules.ts";

const shown = 5;
const tierPattern = /^[\s*_`>#[(-]*(low|medium|high)\b/i;

const tierNamed = (body: string): PrTier | undefined => {
	const word = tierPattern.exec(
		prSectionRead({ body, heading: "Risk tier" }),
	)?.[1];
	if (word === undefined) return undefined;
	return word.toLowerCase() === "high"
		? "High"
		: word.toLowerCase() === "low"
			? "Low"
			: "Medium";
};

// The paths that set the tier, a handful of them.
const because = (paths: readonly string[], tier: PrTier): string => {
	const set = paths.filter((path) => prTierOfPath(path) === tier);
	const rest = set.length - shown;
	return `${set.slice(0, shown).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
};

export const prTierCheck = ({
	body,
	paths,
}: {
	body: string;
	paths: readonly string[];
}): string[] => {
	const computed = prTierOf(paths);
	const named = tierNamed(body);
	const problems: string[] = [];
	if (named === undefined) {
		problems.push(
			`the body has no tier under \`## Risk tier\`: write ${computed} (or higher) as the first word of that section; this change is ${computed} because of ${because(paths, computed)}`,
		);
	} else if (prTierOfRank(named) < prTierOfRank(computed)) {
		problems.push(
			`the body names the tier ${named}, but this change is ${computed} because of ${because(paths, computed)}: write ${computed} as the first word under \`## Risk tier\``,
		);
	}
	if (
		computed === "High" &&
		prSectionRead({ body, heading: "Why this is safe" }) === ""
	) {
		problems.push(
			`this change is High (${because(paths, "High")}) and the \`## Why this is safe\` section is missing or empty: write there why it cannot do harm, what you checked and what still enforces it`,
		);
	}
	return problems;
};
