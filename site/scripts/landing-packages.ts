import { markdownSectionRead } from "./markdown-section.ts";
import { markdownTableRead } from "./markdown-table.ts";

export type LandingPackages = { name: string; need: string; runsOn: string }[];

// The `## Packages` table: "I need to…", the Package (a link to `packages/<name>`) and what it runs on.
export const landingPackagesRead = (readme: string): LandingPackages =>
	markdownTableRead(markdownSectionRead(readme, "Packages")).map(
		([need = "", link = "", runsOn = ""]) => {
			const name = /\]\(packages\/([\w-]+)\)/.exec(link)?.[1];
			if (name === undefined) {
				throw new Error(`landingPackagesRead: no Package link in "${link}"`);
			}

			return { name, need, runsOn };
		},
	);
