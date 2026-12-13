import { nodeTypesMajorRead } from "./node-types-major-read.ts";
import { nodeTypesPattern } from "./node-types-pattern.ts";

// Keeps the range when the major already matches, so Dependabot's minor bumps survive; a new
// major starts at `^<major>.0.0` and `pnpm install` settles the lockfile.
export const nodeTypesRewrite = (text: string, major: string): string =>
	nodeTypesMajorRead(text) === major
		? text
		: text.replace(nodeTypesPattern, `$1"^${major}.0.0"`);
