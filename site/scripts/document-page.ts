import { frontmatterCreate } from "./frontmatter.ts";
import { pageDescriptionFind } from "./page-description.ts";

export type DocumentPageOptions = {
	markdown: string;
	order?: number | null;
	title?: string | null;
};

// A page from a Markdown document whose first line is its `# Title`: the title moves to the
// frontmatter, so the page does not show it twice. Throws when the document has no title line.
export const documentPageCreate = ({
	markdown,
	order,
	title,
}: DocumentPageOptions): string => {
	const [heading = "", ...rest] = markdown.split("\n");
	const found = /^# (.+)$/.exec(heading)?.[1];
	if (found === undefined) {
		throw new Error(
			"documentPageCreate: the document must open with a # title",
		);
	}
	const body = rest.join("\n").trimStart();
	const fields = {
		description: pageDescriptionFind(body),
		title: title ?? found,
		...(order === undefined || order === null ? {} : { sidebar: { order } }),
	};

	return `${frontmatterCreate(fields)}${body}`;
};
