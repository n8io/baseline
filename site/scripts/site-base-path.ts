// A path under the site's base as an absolute path with the base in front, keeping the hash.
// The placeholder origin only lets `new URL` do the joining and the slashes.
export const siteBasePathCreate = (base: string, path: string): string => {
	const url = new URL(path, new URL(base, "https://site.invalid"));

	return `${url.pathname}${url.search}${url.hash}`;
};
