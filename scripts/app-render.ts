import {
	filesWrite,
	templateFinish,
} from "../apps/app/scripts/template-render-tree.ts";
import type {
	TemplateAnswers,
	TemplateFile,
} from "../apps/app/scripts/template-render-types.ts";
import { releaseRender } from "../apps/app/scripts/template-upgrade-keep.ts";
import { toolsDirectory } from "./tools-directory.ts";

// Renders a release's files with that release's own render code into a new directory.
export const appRender = async ({
	answers,
	directory,
	files,
}: {
	answers: TemplateAnswers;
	directory: string;
	files: TemplateFile[];
}): Promise<void> => {
	filesWrite(directory, await releaseRender(files, answers));
	templateFinish(directory, toolsDirectory);
};
