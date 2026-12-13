// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The suppression comments the quality ratchet counts. A bracket in each pattern keeps this file from matching itself.
export const qualitySuppressions = {
	biomeIgnore: "biome-ignor[e]",
	tsExpectError: "@ts-expect-erro[r]",
	tsIgnore: "@ts-ignor[e]",
} as const;

// Suppressing these Biome rules hides a skipped or focused test: banned outright, never ratcheted.
export const qualitySuppressionsBanned =
	"biome-ignor[e].*(noSkippedTests|noFocusedTests)";
