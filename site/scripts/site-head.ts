import { sharedHtmlJsonEscape } from "@n8io/baseline-shared";

export type SiteHeadEntry = {
	attrs: Record<string, string>;
	content?: string;
	tag: "link" | "meta" | "script";
};

export type SiteHeadOptions = {
	base: string;
	description: string;
	entryId: string;
	pathname: string;
	site: string;
	title: string;
};

export type SiteHead = {
	canonical: string;
	entries: SiteHeadEntry[];
};

const repository = "https://github.com/n8io/baseline";

// The tags Starlight leaves out: a canonical URL on `latest/` (a frozen `v<major>/` copy names the
// latest page, so search engines index one), the page's Open Graph image (built by src/pages/og),
// the theme colour, and on the landing page a `website` type and JSON-LD for the code.
export const siteHeadCreate = ({
	base,
	description,
	entryId,
	pathname,
	site,
	title,
}: SiteHeadOptions): SiteHead => {
	const home = new URL(base, site);
	const latest = /\/v\d+\/$/.test(home.pathname)
		? new URL("../latest/", home)
		: home;
	const canonical = new URL(
		pathname.startsWith(home.pathname)
			? pathname.slice(home.pathname.length)
			: "",
		latest,
	);
	const image = new URL(`og/${entryId}.png`, home).href;
	const landing = entryId === "index";
	const meta = (attrs: Record<string, string>): SiteHeadEntry => ({
		attrs,
		tag: "meta",
	});

	return {
		canonical: canonical.href,
		entries: [
			meta({ content: image, property: "og:image" }),
			meta({ content: "1200", property: "og:image:width" }),
			meta({ content: "630", property: "og:image:height" }),
			meta({ content: title, property: "og:image:alt" }),
			meta({ content: image, name: "twitter:image" }),
			meta({ content: title, name: "twitter:title" }),
			meta({ content: description, name: "twitter:description" }),
			meta({ content: "#0a0a0a", name: "theme-color" }),
			...(landing
				? [
						meta({ content: "website", property: "og:type" }),
						{
							attrs: { type: "application/ld+json" },
							content: sharedHtmlJsonEscape({
								"@context": "https://schema.org",
								"@type": "SoftwareSourceCode",
								codeRepository: repository,
								description,
								license: new URL("blob/main/LICENSE", `${repository}/`).href,
								name: title,
								programmingLanguage: "TypeScript",
								url: latest.href,
							}),
							tag: "script" as const,
						},
					]
				: []),
		],
	};
};
