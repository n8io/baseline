import { pieceIsKnown, pieces } from "../apps/app/scripts/pieces-names.ts";

// The Pieces in an order piece-remove accepts: a Piece goes after the ones its `after` names
// (redis after cache and live, sdk after cli), whatever order they were asked for.
export const piecesRemovalOrder = (asked: string[]): string[] => {
	const ordered: string[] = [];
	let rest: string[] = asked.filter(pieceIsKnown);
	while (rest.length > 0) {
		const ready = rest
			.filter(pieceIsKnown)
			.filter((name) =>
				(pieces[name].after ?? []).every((later) => !rest.includes(later)),
			);
		// A cycle cannot happen (the removals are a fixed list); take the rest as given if it did.
		const next = ready.length > 0 ? ready : rest;
		ordered.push(...next);
		rest = rest.filter((name) => !next.includes(name));
	}
	return ordered;
};
