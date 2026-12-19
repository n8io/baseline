// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The workflow files that run on a schedule, bar this audit's own: its run is still going while it reads the others.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const workflows = join(
	fileURLToPath(new URL("..", import.meta.url)),
	".github",
	"workflows",
);
const skipped = new Set(["audit-nightly.yml"]);

export const auditWorkflowsList = (): string[] =>
	readdirSync(workflows)
		.filter((file) => file.endsWith(".yml") && !skipped.has(file))
		.filter((file) =>
			/^\s{2}schedule:/m.test(readFileSync(join(workflows, file), "utf8")),
		);
