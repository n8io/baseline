export type PrPreFile = { added: number; deleted: number; path: string };

export type PrPreLine = { level: "fail" | "ok" | "warn"; text: string };

// Generated or lockfile content never counts toward the size limit.
const generated = /(^|\/)(pnpm-lock\.yaml|CHANGELOG\.md)$|\.svg$/;
const sizeLimit = 1500;
const isDoc = (path: string) => path.endsWith(".md");
const isChangeset = (path: string) =>
	/^\.changeset\/(?!README).+\.md$/.test(path);
const publishes = (path: string) =>
	/^packages\/[^/]+\/src\//.test(path) &&
	!/\.test\.ts$|\.contract\.ts$/.test(path);

export const prPreCheck = (files: PrPreFile[]): PrPreLine[] => {
	const lines: PrPreLine[] = [];
	const changed = files
		.filter((f) => !generated.test(f.path))
		.reduce((sum, f) => sum + f.added + f.deleted, 0);
	lines.push(
		changed > sizeLimit
			? {
					level: "fail",
					text: `${changed} changed lines, over ${sizeLimit}: split the work`,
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
	return lines;
};
