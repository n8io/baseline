import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "./repo-root.ts";

// The text of a file under the repository's `.github/workflows`.
export const workflowRead = (file: string): string =>
	readFileSync(join(repoRoot, ".github/workflows", file), "utf8");
