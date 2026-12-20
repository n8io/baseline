// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Changed lines in a diff, added plus deleted, without the files prSizeExcluded names and the files the
// generators create (prSizeFileIsGenerated).
import { prSizeExcluded } from "./pr-size-excluded.ts";
import { prSizeFileIsGenerated } from "./pr-size-file-is-generated.ts";

export type PrSizeFile = {
	added: number;
	// Whether the pull request creates the file; unknown (null or left out) counts as an edit.
	created?: boolean | null;
	deleted: number;
	path: string;
};

export const prSizeCount = (files: PrSizeFile[]): number =>
	files
		.filter(
			({ created, path }) =>
				!prSizeExcluded.test(path) && !prSizeFileIsGenerated({ created, path }),
		)
		.reduce((sum, { added, deleted }) => sum + added + deleted, 0);
