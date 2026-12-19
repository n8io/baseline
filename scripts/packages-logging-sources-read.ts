// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Reads every Package's production source (not tests, contracts or test fixtures) for the logging audit.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PackagesLoggingSource } from "./packages-logging-problems.ts";

const root = fileURLToPath(new URL("../packages", import.meta.url));

const pathsList = (directory: string): string[] =>
	readdirSync(directory).flatMap((name) => {
		const path = join(directory, name);
		if (statSync(path).isDirectory()) {
			return name === "node_modules" || name === "dist" ? [] : pathsList(path);
		}
		return path.endsWith(".ts") &&
			!/\.(test|contract)\.ts$/.test(path) &&
			!path.includes("-test-fixtures")
			? [path]
			: [];
	});

export const packagesLoggingSourcesRead = (): PackagesLoggingSource[] =>
	readdirSync(root)
		.filter((name) =>
			statSync(join(root, name, "src"), {
				throwIfNoEntry: false,
			})?.isDirectory(),
		)
		.flatMap((name) => pathsList(join(root, name, "src")))
		.map((path) => ({
			file: path.slice(root.length + 1),
			source: readFileSync(path, "utf8"),
		}));
