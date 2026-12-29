import { prSizeCount } from "../apps/app/scripts/pr-size-count.ts";
import { prSizeLimit } from "../apps/app/scripts/pr-size-limit.ts";
import { prSizeExcluded } from "./pr-size-excluded.ts";
import { prTierOf, prTierOfPath } from "./pr-tier-of.ts";

export type PrPreFile = { added: number; deleted: number; path: string };

export type PrPreLine = { level: "fail" | "ok" | "warn"; text: string };

const isDoc = (path: string) => path.endsWith(".md");
const isChangeset = (path: string) =>
	/^\.changeset\/(?!README).+\.md$/.test(path);
const publishes = (path: string) =>
	/^packages\/[^/]+\/src\//.test(path) &&
	!/\.test\.ts$|\.contract\.ts$/.test(path);

export const prPreCheck = (files: PrPreFile[]): PrPreLine[] => {
	const lines: PrPreLine[] = [];
	const changed = prSizeCount(files, prSizeExcluded);
	lines.push(
		changed > prSizeLimit
			? {
					level: "fail",
					text: `${changed} changed lines, over ${prSizeLimit}: split the work`,
				}
			: { level: "ok", text: `${changed} changed lines` },
	);
	const needsChangeset = files.some((f) => publishes(f.path));
	const hasChangeset = files.some((f) => isChangeset(f.path));
	lines.push(
		needsChangeset && !hasChangeset
			? {
					level: "warn",
					text: "a Package's source changed and no changeset was added (fine only if nothing published changes)",
				}
			: { level: "ok", text: "changeset matches the change" },
	);
	const docsOnly =
		files.length > 0 &&
		files.every((f) => isDoc(f.path) || isChangeset(f.path));
	lines.push({
		level: "ok",
		text: docsOnly
			? "review: skip the model review (Markdown only)"
			: "review: run one Sonnet review after `pnpm check` and the tests pass",
	});
	const paths = files.map((f) => f.path);
	const tier = prTierOf(paths);
	const setBy = paths.filter((path) => prTierOfPath(path) === tier).slice(0, 3);
	lines.push({
		level: "ok",
		text: `risk tier: ${tier} (${setBy.join(", ") || "no files"}): write it first under \`## Risk tier\`${tier === "High" ? " and add a `## Why this is safe` section" : ""}`,
	});
	return lines;
};
