export type LandingTextPart = { code: boolean; text: string };

// A README text split at its `backtick` spans, so the page can show each span as code.
export const landingTextSplit = (text: string): LandingTextPart[] =>
	text
		.split("`")
		.map((part, index) => ({ code: index % 2 === 1, text: part }))
		.filter((part) => part.text !== "");
