// The root `index.html` of the published site: it sends a visitor to `latest/`.
export const siteRedirectPageCreate = (target: string): string =>
	`<!doctype html>
<meta charset="utf-8">
<title>baseline</title>
<meta http-equiv="refresh" content="0; url=${target}">
<link rel="canonical" href="${target}">
<a href="${target}">baseline</a>
`;
