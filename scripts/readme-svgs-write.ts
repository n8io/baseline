import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readmeSvgDirectory } from "./readme-svg-directory.ts";
import { readmeSvgsRender } from "./readme-svgs-render.ts";

export const readmeSvgsWrite = async (root: string): Promise<void> => {
	const directory = join(root, readmeSvgDirectory);
	mkdirSync(directory, { recursive: true });
	for (const [name, svg] of await readmeSvgsRender()) {
		writeFileSync(join(directory, `${name}.svg`), svg);
	}
};
