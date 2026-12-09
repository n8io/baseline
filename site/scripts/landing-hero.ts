// The alt text of the README's hero animation, which the landing page reuses for the same diagram.
export const landingHeroRead = (readme: string): string => {
	const alt =
		/<img[^>]*src="docs\/readme\/root-hero\.svg"[^>]*alt="([^"]*)"/.exec(
			readme,
		)?.[1];
	if (alt === undefined)
		throw new Error("landingHeroRead: no root-hero.svg image with alt text");

	return alt;
};
