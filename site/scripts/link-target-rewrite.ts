import path from "node:path";
import { siteBasePathCreate } from "./site-base-path.ts";
import { sitePagePathFind } from "./site-page-path.ts";

export type LinkTargetRewriteOptions = {
	base: string;
	pathKind: (repoPath: string) => "directory" | "file" | "missing";
	ref: string;
	source: string;
	target: string;
};

// The new target of one link, and the diagram it needs copied into the build, if any.
export type LinkTargetRewritten = { asset?: string; target: string };

const repositoryUrl = "https://github.com/n8io/baseline/";
const diagramPattern = /^\/n8io\/baseline\/main\/docs\/readme\/([\w-]+\.svg)$/;

// A link with a scheme stays as it is, unless it is a diagram on raw.githubusercontent.com, which the build carries.
const absoluteLinkRewrite = ({
	base,
	target,
}: {
	base: string;
	target: string;
}): LinkTargetRewritten => {
	const url = URL.canParse(target) ? new URL(target) : undefined;
	const diagram =
		url?.host === "raw.githubusercontent.com"
			? diagramPattern.exec(url.pathname)?.[1]
			: undefined;

	return diagram === undefined
		? { target }
		: {
				asset: diagram,
				target: siteBasePathCreate(base, `readme/${diagram}`),
			};
};

// A link in a README or document, as the site must have it: another Package or document becomes its
// site page; a diagram is copied into the build and linked from it, so a frozen version keeps its own;
// any other repository file is a GitHub link pinned to the release ref. A link outside the repository
// and a bare `#anchor` stay as they are. A link to a repository path that does not exist throws.
export const linkTargetRewrite = ({
	base,
	pathKind,
	ref,
	source,
	target,
}: LinkTargetRewriteOptions): LinkTargetRewritten => {
	if (target.startsWith("#") || target.startsWith("/")) return { target };
	if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
		return absoluteLinkRewrite({ base, target });
	}
	const hashAt = target.indexOf("#");
	const file = hashAt === -1 ? target : target.slice(0, hashAt);
	const hash = hashAt === -1 ? "" : target.slice(hashAt);
	const repoPath = path.posix.join(path.posix.dirname(source), file);
	if (repoPath.startsWith("..")) {
		throw new Error(
			`linkTargetRewrite: ${source} links outside the repository: ${target}`,
		);
	}
	const diagram = /^docs\/readme\/([\w-]+\.svg)$/.exec(repoPath)?.[1];
	if (diagram !== undefined) {
		return {
			asset: diagram,
			target: siteBasePathCreate(base, `readme/${diagram}`),
		};
	}
	const page = sitePagePathFind(repoPath);
	if (page !== undefined)
		return { target: siteBasePathCreate(base, `${page}${hash}`) };
	const kind = pathKind(repoPath);
	if (kind === "missing") {
		throw new Error(
			`linkTargetRewrite: ${source} links to ${repoPath}, which is not in the repository`,
		);
	}
	const view = kind === "directory" ? "tree" : "blob";

	const onGitHub = new URL([view, ref, repoPath].join("/"), repositoryUrl);
	onGitHub.hash = hash;

	return { target: onGitHub.href };
};
