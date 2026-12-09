// Writes the site's content from the repository, so the site cannot drift from the code: the landing
// data from the root README, and a page each for the Packages' READMEs, docs/getting-started.md and
// docs/adr. Everything it writes is gitignored; change the README, not the site.
// Usage: node scripts/site-content-write.ts   (SITE_BASE sets the base path, SITE_REF pins repository links to a commit, default main)
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import path from "node:path";
import { type SiteContentRepo, siteContentCreate } from "./site-content.ts";

const siteRoot = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(siteRoot, "..");

const repo: SiteContentRepo = {
	list: (folder) => readdirSync(path.join(repoRoot, folder)),
	pathKind: (repoPath) => {
		const full = path.join(repoRoot, repoPath);

		return existsSync(full)
			? statSync(full).isDirectory()
				? "directory"
				: "file"
			: "missing";
	},
	read: (repoPath) => readFileSync(path.join(repoRoot, repoPath), "utf8"),
};

const { version } = JSON.parse(repo.read("apps/app/package.json")) as {
	version: string;
};
const content = siteContentCreate({
	base: process.env["SITE_BASE"] ?? "/",
	// The release workflow passes the release commit, which exists even when only Packages were released.
	ref: process.env["SITE_REF"] ?? "main",
	repo,
});

const generated = [
	path.join(siteRoot, "src/content/docs"),
	path.join(siteRoot, "src/generated"),
	path.join(siteRoot, "public/readme"),
];
for (const folder of generated) {
	rmSync(folder, { force: true, recursive: true });
	mkdirSync(folder, { recursive: true });
}
for (const { content: text, path: page } of content.pages) {
	const file = path.join(siteRoot, "src/content/docs", page);
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, text);
}
writeFileSync(
	path.join(siteRoot, "src/generated/landing.json"),
	`${JSON.stringify({ ...content.landing, version }, null, "\t")}\n`,
);
for (const asset of content.assets) {
	cpSync(
		path.join(repoRoot, "docs/readme", asset),
		path.join(siteRoot, "public/readme", asset),
	);
}
process.stdout.write(
	`site-content-write: ${content.pages.length} pages, ${content.assets.length} diagrams\n`,
);
