import { describe, expect, it } from "vitest";
import {
	type GuardrailReview,
	guardrailApprovalIsGiven,
} from "./guardrail-approval-is-given.ts";

const review = (
	state: string,
	at: string,
	overrides: Partial<GuardrailReview> = {},
): GuardrailReview => ({
	body: "",
	commit_id: "abc",
	state,
	submitted_at: at,
	user: { login: "n8io" },
	...overrides,
});
const found = (reviews: GuardrailReview[]) =>
	guardrailApprovalIsGiven({ approver: "n8io", head: "abc", reviews });

describe("guardrailApprovalIsGiven", () => {
	it("finds no approval without a review by the approver on the head commit", () => {
		expect(found([])).toBe(false);
		expect(found([review("APPROVED", "1", { commit_id: "old" })])).toBe(false);
		expect(found([review("APPROVED", "1", { user: { login: "x" } })])).toBe(
			false,
		);
		expect(found([review("COMMENT", "1", { body: "looks fine" })])).toBe(false);
	});

	it("finds an approving review, or a review whose body is approve", () => {
		expect(found([review("APPROVED", "1")])).toBe(true);
		expect(found([review("COMMENT", "1", { body: " Approve\n" })])).toBe(true);
	});

	it("lets a later changes-requested or dismissed review take the approval back", () => {
		expect(
			found([review("APPROVED", "1"), review("CHANGES_REQUESTED", "2")]),
		).toBe(false);
		expect(found([review("APPROVED", "1"), review("DISMISSED", "2")])).toBe(
			false,
		);
		expect(
			found([review("CHANGES_REQUESTED", "1"), review("APPROVED", "2")]),
		).toBe(true);
	});
});
