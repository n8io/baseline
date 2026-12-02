import { createInterface } from "node:readline/promises";
import type { AppCreateArgs } from "./app-create-args.ts";

const kebabPattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export const answersAsk = async (
	args: AppCreateArgs,
): Promise<{ description: string; name: string }> => {
	const prompt = createInterface({
		input: process.stdin,
		output: process.stdout,
	});
	const ask = async (given: string | null, question: string) =>
		given ?? (await prompt.question(`${question} `)).trim();
	try {
		const name = await ask(args.name, "Repository name (kebab-case):");
		const description = await ask(
			args.description,
			"One-line project description:",
		);
		if (!kebabPattern.test(name)) {
			throw new Error(`name "${name}" is not kebab-case`);
		}
		if (description === "") throw new Error("the description is required");
		return { description, name };
	} finally {
		prompt.close();
	}
};
