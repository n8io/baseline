import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TemplateAnswers } from "../apps/app/scripts/template-render-types.ts";
import { envFilesWrite } from "./env-files-write.ts";

// Writes the answers a rendered project keeps: env files and .template.json.
export const answersWrite = ({
	answers,
	directory,
}: {
	answers: TemplateAnswers & { release: string };
	directory: string;
}): void => {
	envFilesWrite(directory);
	writeFileSync(
		join(directory, ".template.json"),
		`${JSON.stringify(
			{
				description: answers.description,
				release: answers.release,
			},
			null,
			"\t",
		)}\n`,
	);
};
