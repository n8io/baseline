import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { siteHeadCreate } from "../scripts/site-head.ts";

// Adds the SEO and link-preview tags Starlight leaves out (scripts/site-head.ts says which).
export const onRequest = defineRouteMiddleware((context) => {
	const route = context.locals.starlightRoute;
	const { canonical, entries } = siteHeadCreate({
		base: import.meta.env.BASE_URL,
		description: route.entry.data.description ?? "",
		entryId: route.id === "" ? "index" : route.id,
		pathname: context.url.pathname,
		site: context.site?.href ?? "https://n8io.github.io",
		title: route.entry.data.title,
	});
	const replaced = new Set(
		entries.map(({ attrs }) => attrs["property"] ?? attrs["name"]),
	);
	// mutates: Starlight's route middleware hands over the route's head to edit in place.
	route.head = [
		...route.head
			.filter(
				({ attrs }) =>
					!replaced.has(String(attrs?.["property"] ?? attrs?.["name"])),
			)
			.map((entry) =>
				entry.tag === "link" && entry.attrs?.["rel"] === "canonical"
					? { ...entry, attrs: { ...entry.attrs, href: canonical } }
					: entry.tag === "meta" && entry.attrs?.["property"] === "og:url"
						? { ...entry, attrs: { ...entry.attrs, content: canonical } }
						: entry,
			),
		...entries,
	];
});
