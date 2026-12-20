// The text of a Template feedback issue. Not a command: template-feedback.ts imports it.

export type TemplateFeedback = {
	actual: string;
	expected: string;
	failing: string;
	piecesKept: string[];
	release: string;
	title: string;
};

// The issue body, under the headings of .github/ISSUE_TEMPLATE/template-feedback.yml in baseline.
export const templateFeedbackBodyCreate = (
	feedback: TemplateFeedback,
): string =>
	[
		["Template release", `app@${feedback.release}`],
		["Pieces kept", feedback.piecesKept.join(", ") || "none listed"],
		["Failing command or CI run", feedback.failing],
		["Expected", feedback.expected],
		["Actual", feedback.actual],
	]
		.map(([heading, text]) => `### ${heading}\n\n${text}`)
		.join("\n\n");
