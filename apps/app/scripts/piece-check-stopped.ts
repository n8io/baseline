// The lines piece-check ends with when a Piece's check stopped before it ended: the time limit, or a
// crash or a kill. Neither says anything about the Piece.
export const pieceCheckStopped = (
	ends: { piece: string; timedOutSeconds?: number | null }[],
): string => {
	const seconds = ends.find((end) => end.timedOutSeconds)?.timedOutSeconds;
	const namesOf = (timedOut: boolean) =>
		ends
			.filter((end) => Boolean(end.timedOutSeconds) === timedOut)
			.map((end) => end.piece)
			.join(", ");
	return [
		namesOf(true) &&
			`piece-check: the check of ${namesOf(true)} went over its ${seconds} s limit and was stopped, which blames no piece. What it printed above shows how far it got.`,
		namesOf(false) &&
			`piece-check: the check of ${namesOf(false)} stopped before it ended (a crash or a kill, often out of memory), which blames no piece. Run it again.`,
	]
		.filter(Boolean)
		.join("\n");
};
