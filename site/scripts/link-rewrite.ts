import {
	type LinkTargetRewriteOptions,
	linkTargetRewrite,
} from "./link-target-rewrite.ts";

export type LinkRewriteOptions = Omit<LinkTargetRewriteOptions, "target"> & {
	markdown: string;
};

export type LinkRewritten = { assets: string[]; markdown: string };

// A Markdown link `](target)` or an HTML `href="target"` / `src="target"`.
const linkPattern =
	/(\]\()([^)\s]+)((?:\s+"[^"]*")?\))|((?:href|src)=")([^"]+)(")/g;

// Rewrites every link outside a fenced code block with linkTargetRewrite, and lists the diagrams
// those links need copied into the build.
export const linkRewrite = ({
	markdown,
	...options
}: LinkRewriteOptions): LinkRewritten => {
	const assets: string[] = [];
	let fenced = false;
	const lines = markdown.split("\n").map((line) => {
		const fence = /^\s*(?:```|~~~)/.test(line);
		if (fence) fenced = !fenced;
		if (fenced || fence) return line;

		return line.replace(
			linkPattern,
			(_match: string, ...groups: (string | undefined)[]) => {
				const [open1, target1, close1, open2, target2, close2] = groups;
				const rewritten = linkTargetRewrite({
					...options,
					target: (target1 ?? target2) as string,
				});
				if (rewritten.asset !== undefined) assets.push(rewritten.asset);

				return `${open1 ?? open2}${rewritten.target}${close1 ?? close2}`;
			},
		);
	});

	return { assets, markdown: lines.join("\n") };
};
