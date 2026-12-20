import { describe, expect, it } from "vitest";
import { templateFeedbackBody } from "./template-feedback-body.ts";

const feedback = {
	actual: "exit 1",
	expected: "exit 0",
	failing: "pnpm run ci",
	piecesKept: ["ui"],
	release: "30.1.0",
	title: "ci fails",
};

describe("templateFeedbackBody", () => {
	it("names the release, the Pieces and what failed under the issue form's headings", () => {
		expect(templateFeedbackBody(feedback)).toBe(
			[
				"### Template release\n\napp@30.1.0",
				"### Pieces kept\n\nui",
				"### Failing command or CI run\n\npnpm run ci",
				"### Expected\n\nexit 0",
				"### Actual\n\nexit 1",
			].join("\n\n"),
		);
	});

	it("says so when no Piece is listed", () => {
		expect(templateFeedbackBody({ ...feedback, piecesKept: [] })).toContain(
			"### Pieces kept\n\nnone listed",
		);
	});
});
