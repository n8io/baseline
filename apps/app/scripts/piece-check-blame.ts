// The line piece-check ends with when removing a Piece breaks the check: which Piece, what in a
// Project usually uses it outside its markers, and how to keep it.

// What a Project adds that uses a Piece without wrapping it in markers.
const pieceUsers: Record<string, string> = {
	queue:
		"A Model's Schedule, a Use case that publishes an Event and an Event handler all use the queue",
};

export const pieceCheckBlame = (pieces: string[]): string => {
	const users = pieces.flatMap((piece) =>
		pieceUsers[piece] === undefined ? [] : [`${pieceUsers[piece]}. `],
	);
	return `piece-check: ${pieces.join(", ")} can no longer be removed. ${users.join("")}Wrap the code that uses it in piece markers (docs/agents/pieces.md), or list the Piece in piecesKept in .template.json if this Project keeps it.`;
};
