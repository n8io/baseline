// The Git ref repository links point at: the release's tag when the site is built for one, `main`
// otherwise, so a frozen version keeps linking to the files it was built from.
export const siteRefCreate = ({
	release,
	version,
}: {
	release: boolean;
	version: string;
}): string => (release ? `app@${version}` : "main");
