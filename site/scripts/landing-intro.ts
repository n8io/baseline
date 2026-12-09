// The README's one-paragraph intro: the first paragraph before `## Start` that is not HTML.
export const landingIntroRead = (readme: string): string => {
	const head = readme.slice(0, readme.indexOf("\n## Start"));
	const intro = head
		.split(/\n{2,}/)
		.map((paragraph) => paragraph.trim())
		.find((paragraph) => paragraph !== "" && !paragraph.startsWith("<"));
	if (intro === undefined)
		throw new Error("landingIntroRead: no intro paragraph");

	return intro;
};
