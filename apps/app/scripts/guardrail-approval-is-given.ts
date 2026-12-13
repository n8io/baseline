export type GuardrailReview = {
	body: string | null;
	commit_id: string;
	state: string;
	submitted_at?: string | undefined;
	user: { login: string } | null;
};

// A review body that approves: GitHub refuses an approval from the author of a pull request, and agents open
// the pull requests as their owner, so the owner approves with a review that says only `approve`.
const approveBody = /^\s*approve\s*$/i;

// Whether the approver's last say on this head commit is an approval: an APPROVED review, or a review whose
// body is `approve`. A later CHANGES_REQUESTED or DISMISSED review takes it back, and a review of an older
// commit counts for nothing, so a push needs a new approval.
export const guardrailApprovalIsGiven = ({
	approver,
	head,
	reviews,
}: {
	approver: string;
	head: string;
	reviews: GuardrailReview[];
}): boolean => {
	const verdicts = reviews
		.filter(
			({ commit_id, user }) =>
				commit_id === head &&
				user?.login.toLowerCase() === approver.toLowerCase(),
		)
		.toSorted((a, b) =>
			(a.submitted_at ?? "").localeCompare(b.submitted_at ?? ""),
		)
		.flatMap(({ body, state }) => {
			if (state === "APPROVED") return [true];
			if (state === "CHANGES_REQUESTED" || state === "DISMISSED")
				return [false];
			return approveBody.test(body ?? "") ? [true] : [];
		});
	return verdicts.at(-1) === true;
};
