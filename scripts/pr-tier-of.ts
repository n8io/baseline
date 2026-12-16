// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The risk tier of a change: the highest tier of any changed path (prTierRules).
import { type PrTier, prTierRules } from "./pr-tier-rules.ts";

const rank: Record<PrTier, number> = { High: 2, Low: 0, Medium: 1 };

export const prTierOfPath = (path: string): PrTier =>
	prTierRules.find(({ pattern }) => pattern.test(path))?.tier ?? "Medium";

export const prTierOf = (paths: readonly string[]): PrTier =>
	paths
		.map(prTierOfPath)
		.reduce<PrTier>(
			(top, tier) => (rank[tier] > rank[top] ? tier : top),
			"Low",
		);

export const prTierOfRank = (tier: PrTier): number => rank[tier];
