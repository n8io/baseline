import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

const diagramDirectory = join(import.meta.dirname, "readme-svg");

// Every diagram, by name, rendered.
export const readmeSvgsRender = async (): Promise<Map<string, string>> => {
	const files = readdirSync(diagramDirectory)
		.filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
		.sort();
	const entries = await Promise.all(
		files.map(async (file): Promise<[string, string]> => {
			const diagram = (await import(
				pathToFileURL(join(diagramDirectory, file)).href
			)) as { default?: unknown };
			if (typeof diagram.default !== "string") {
				throw new Error(
					`scripts/readme-svg/${file} must default-export its SVG as a string`,
				);
			}
			return [basename(file, ".ts"), diagram.default];
		}),
	);
	return new Map(entries);
};
