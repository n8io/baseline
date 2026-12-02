import { serviceImagePattern } from "./service-image-pattern.ts";

// Rewrites each pinned digest that the registry now resolves differently. `resolved` maps
// `name:tag` to the current digest; an image it does not name keeps its pin.
export const serviceImagesRewrite = (
	text: string,
	resolved: Map<string, string>,
): string =>
	text.replace(serviceImagePattern, (whole: string) => {
		const [nameTag = "", digest = ""] = whole.split("@");
		const current = resolved.get(nameTag);
		if (current === undefined || current === digest) return whole;
		return `${nameTag}@${current}`;
	});
