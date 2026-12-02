import { serviceImagePattern } from "./service-image-pattern.ts";

export type ServiceImage = { digest: string; name: string; tag: string };

// Every pinned service image in one workflow's text.
export const serviceImagesRead = (text: string): ServiceImage[] =>
	[...text.matchAll(serviceImagePattern)].map((m) => ({
		digest: m[3] ?? "",
		name: m[1] ?? "",
		tag: m[2] ?? "",
	}));
