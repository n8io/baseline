import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { monorepo } from "./monorepo.ts";
import { releaseWarning } from "./release-warning.ts";

export const releaseWarningRead = (release: string): string | null =>
	releaseWarning({
		changesets: readdirSync(join(monorepo, ".changeset")).filter(
			(file) => file.endsWith(".md") && file !== "README.md",
		).length,
		checkoutRelease: (
			JSON.parse(
				readFileSync(join(monorepo, "apps/app/package.json"), "utf8"),
			) as { version: string }
		).version,
		release,
	});
