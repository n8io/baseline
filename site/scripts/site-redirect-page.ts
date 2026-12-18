import { sharedHtmlEscape } from "@n8io/baseline-shared";

// The root `index.html` of the published site: it sends a visitor to `latest/`.
export const siteRedirectPageCreate = (target: string): string => {
	const href = sharedHtmlEscape(target);
	return `<!doctype html>
<meta charset="utf-8">
<title>baseline</title>
<meta http-equiv="refresh" content="0; url=${href}">
<link rel="canonical" href="${href}">
<a href="${href}">baseline</a>
`;
};
