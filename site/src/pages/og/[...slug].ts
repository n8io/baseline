import { getCollection } from "astro:content";
import { createRequire } from "node:module";
import { OGImageRoute } from "astro-og-canvas";

// One 1200x630 link-preview image per page, in the Graphite palette, at og/<page id>.png.
const font = (weight: number) =>
	createRequire(import.meta.url).resolve(
		`@fontsource/inter/files/inter-latin-${weight}-normal.woff`,
	);
type PageData = { description?: string | undefined; title: string };
// Typed here because plain tsc does not read Astro's generated collection types.
const entries: { data: PageData; id: string }[] = await getCollection("docs");

export const { getStaticPaths, GET } = await OGImageRoute({
	getImageOptions: (_path: string, page: PageData) => ({
		bgGradient: [[10, 10, 10]],
		border: { color: [59, 130, 246], side: "inline-start", width: 8 },
		description: page.description ?? "",
		font: {
			description: {
				color: [163, 163, 163],
				families: ["Inter"],
				size: 38,
				weight: "Normal",
			},
			title: {
				color: [237, 237, 237],
				families: ["Inter"],
				size: 76,
				weight: "Bold",
			},
		},
		fonts: [font(400), font(700)],
		padding: 96,
		title: page.title,
	}),
	pages: Object.fromEntries(
		entries.map(({ data, id }): [string, PageData] => [
			id === "" ? "index" : id,
			data,
		]),
	),
});
