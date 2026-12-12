// The four numbers the quality ratchet holds down, per scope.
export const qualityMetrics = [
	"casts",
	"complexity",
	"duplicatedLines",
	"warnings",
] as const;

export type QualityMetrics = Record<(typeof qualityMetrics)[number], number>;
