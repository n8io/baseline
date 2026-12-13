import { matchesGlob } from "node:path";

// The changed files that sit on a guardrail path: the files an agent could use to loosen a check on itself.
// Patterns are the globs of guardrail-paths.json.
export const guardrailPathsMatch = ({
	files,
	patterns,
}: {
	files: string[];
	patterns: string[];
}): string[] =>
	files.filter((file) =>
		patterns.some((pattern) => matchesGlob(file, pattern)),
	);
