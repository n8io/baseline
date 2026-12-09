import { markdownSectionRead } from "./markdown-section.ts";
import { markdownTableRead } from "./markdown-table.ts";

export type LandingPieces = { goes: string; left: string; piece: string }[];

// The `## Pieces` table: piece, what goes, what you're left with.
export const landingPiecesRead = (readme: string): LandingPieces =>
	markdownTableRead(markdownSectionRead(readme, "Pieces")).map(
		([piece = "", goes = "", left = ""]) => ({ goes, left, piece }),
	);
