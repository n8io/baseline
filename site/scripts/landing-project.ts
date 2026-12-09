import { markdownSectionRead } from "./markdown-section.ts";
import { markdownTableRead } from "./markdown-table.ts";

export type LandingProject = { command: string; task: string }[];

// The `## In a Project` table: a task and its command.
export const landingProjectRead = (readme: string): LandingProject =>
	markdownTableRead(markdownSectionRead(readme, "In a Project")).map(
		([task = "", command = ""]) => ({ command, task }),
	);
