import { describe, expect, it } from "vitest";
import { pieceCheckBlame } from "./piece-check-blame.ts";

// Reads and runs no file of the app, only its import.

describe("pieceCheckBlame", () => {
	it("names what in a Project uses the queue, and piecesKept as the way to keep it", () => {
		const blame = pieceCheckBlame(["queue"]);

		expect(blame).toContain("queue can no longer be removed");
		expect(blame).toContain("Schedule");
		expect(blame).toContain("publishes an Event");
		expect(blame).toContain("piecesKept");
	});

	it("keeps the general advice for a Piece with no known user", () => {
		const blame = pieceCheckBlame(["cache", "ui"]);

		expect(blame).toContain("cache, ui can no longer be removed");
		expect(blame).toContain("piece markers");
		expect(blame).not.toContain("Schedule");
	});
});
