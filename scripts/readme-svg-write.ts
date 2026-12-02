// `pnpm readme-svg` writes each diagram in scripts/readme-svg/ (every .ts file at its top level
// but tests) to docs/readme/<file name>.svg. Helpers live in subfolders. test/readmes.test.ts checks the committed files equal this output.
import { resolve } from "node:path";
import { readmeSvgsWrite } from "./readme-svgs-write.ts";

if (import.meta.main) {
	await readmeSvgsWrite(resolve(import.meta.dirname, ".."));
}
