// Template script: part of the agent workflow every Project starts with.
// Changed lines in a diff, added plus deleted, without the files prSizeExcluded names.
import { prSizeExcluded } from "./pr-size-excluded.ts";

export type PrSizeFile = { added: number; deleted: number; path: string };

export const prSizeCount = (files: PrSizeFile[]): number =>
	files
		.filter(({ path }) => !prSizeExcluded.test(path))
		.reduce((sum, { added, deleted }) => sum + added + deleted, 0);
