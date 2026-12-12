import type { QualityDuplication } from "./quality-duplication-run.ts";

// A scope with no TypeScript, or none to compare, has nothing duplicated.
export const qualityDuplicationNone: QualityDuplication = {
	clones: [],
	duplicatedLines: 0,
	percentage: 0,
};
