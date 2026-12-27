import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pieceNames } from "../apps/app/scripts/pieces-names.ts";

const workflow = readFileSync(
	join(resolve(import.meta.dirname, ".."), ".github/workflows/app-ci.yml"),
	"utf8",
);

describe("app-ci.yml pieces", () => {
	it("checks every Piece in its own job, so the check stays fast as Pieces are added", () => {
		const matrix =
			/^ {2}piece:\n[\s\S]*?matrix:\n {8}piece:\n((?: {10}- .+\n)+)/m.exec(
				workflow,
			);
		expect(matrix).not.toBeNull();
		// An entry may name two Pieces (`queue sdk`), which one job checks in turn.
		const listed = [...(matrix?.[1] ?? "").matchAll(/- (.+)\n/g)].flatMap(
			(m) => (m[1] ?? "").split(" "),
		);
		expect([...listed].sort()).toEqual([...pieceNames].sort());
	});

	it("skips the piece jobs on a pull request that cannot change a piece removal", () => {
		expect(workflow).toMatch(
			/^ {2}piece:\n[\s\S]*?if: .*needs\.changes\.outputs\.pieces != 'false'/m,
		);
		expect(workflow).toMatch(
			/pieces: \$\{\{ steps\.diff\.outputs\.pieces \}\}/,
		);
	});

	it("keeps `pieces` as the one aggregate job the ruleset requires", () => {
		expect(workflow).toMatch(/^ {2}pieces:\n {4}needs: piece\n/m);
	});

	it("checks out every blob in `changes`, since a partial clone cannot fetch one without credentials", () => {
		const changes = /^ {2}changes:\n[\s\S]*?^ {2}# Every check/m.exec(workflow);
		expect(changes).not.toBeNull();
		expect(changes?.[0]).toContain("persist-credentials: false");
		expect(changes?.[0]).not.toMatch(/^\s*filter:/m);
	});
});
