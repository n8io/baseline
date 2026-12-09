import { documentPageCreate } from "./document-page.ts";
import { type Landing, landingRead } from "./landing.ts";
import { landingPageCreate } from "./landing-page.ts";
import { linkRewrite } from "./link-rewrite.ts";
import { packagePageCreate } from "./package-page.ts";

// The repository, as far as the site reads it. `list` gives the names in a folder.
export type SiteContentRepo = {
	list: (folder: string) => string[];
	pathKind: (repoPath: string) => "directory" | "file" | "missing";
	read: (repoPath: string) => string;
};

export type SitePage = { content: string; path: string };

export type SiteContent = {
	assets: string[];
	landing: Landing;
	pages: SitePage[];
};

// The diagram the landing page's hero shows.
const heroAsset = "root-hero.svg";

const packagesCheck = (
	listed: readonly string[],
	found: readonly string[],
): void => {
	const missing = listed.filter((name) => !found.includes(name));
	const unlisted = found.filter((name) => !listed.includes(name));
	if (missing.length > 0 || unlisted.length > 0) {
		throw new Error(
			`siteContentCreate: the README's Packages table and packages/ differ (no folder: ${missing.join(", ") || "none"}; no row: ${unlisted.join(", ") || "none"})`,
		);
	}
};

// Every page of the site, as Markdown with its links rewritten, and the diagrams they need copied in.
// Sources: the root README (landing), docs/getting-started.md, each Package's README and docs/adr.
export const siteContentCreate = ({
	base,
	ref,
	repo,
}: {
	base: string;
	ref: string;
	repo: SiteContentRepo;
}): SiteContent => {
	const landing = landingRead(repo.read("README.md"));
	packagesCheck(
		landing.packages.map((row) => row.name),
		repo.list("packages"),
	);
	const rewritten = (source: string) =>
		linkRewrite({
			base,
			markdown: repo.read(source),
			pathKind: repo.pathKind,
			ref,
			source,
		});
	const decisions = repo
		.list("docs/adr")
		.filter((name) => name.endsWith(".md"))
		.sort();

	const sources = [
		...landing.packages.map(({ name }, index) => ({
			create: (markdown: string) =>
				packagePageCreate({ markdown, name, order: index }),
			page: `packages/${name}.md`,
			source: `packages/${name}/README.md`,
		})),
		{
			create: (markdown: string) => documentPageCreate({ markdown, order: 0 }),
			page: "getting-started.md",
			source: "docs/getting-started.md",
		},
		...decisions.map((file) => ({
			create: (markdown: string) =>
				documentPageCreate({
					markdown,
					order:
						file === "README.md" ? 0 : Number.parseInt(file.slice(0, 4), 10),
				}),
			page: file === "README.md" ? "decisions/index.md" : `decisions/${file}`,
			source: `docs/adr/${file}`,
		})),
	].map(({ create, page, source }) => {
		const { assets, markdown } = rewritten(source);

		return { assets, page: { content: create(markdown), path: page } };
	});

	return {
		assets: [
			...new Set([heroAsset, ...sources.flatMap(({ assets }) => assets)]),
		].sort(),
		landing,
		pages: [
			...sources.map(({ page }) => page),
			{ content: landingPageCreate(), path: "index.mdx" },
		],
	};
};
