// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Rewrites quality-ratchet.json with today's counts. Run it after a cleanup lowered a count, so the floor
// follows; never to make a failing test pass after a count rose (fix the code instead).
// Usage: pnpm quality:write
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { qualityMeasure } from "./quality-measure.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const { counts } = await qualityMeasure(root);
writeFileSync(
	new URL("../quality-ratchet.json", import.meta.url),
	`${JSON.stringify(
		Object.fromEntries(
			Object.entries(counts).map(([scope, c]) => [
				scope,
				Object.fromEntries(
					Object.entries(c).sort(([a], [b]) => a.localeCompare(b)),
				),
			]),
		),
		null,
		"\t",
	)}\n`,
);
