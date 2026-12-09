import { frontmatterCreate } from "./frontmatter.ts";

export type PackagePageOptions = {
	markdown: string;
	name: string;
	order: number;
};

// A Package's page: its README with the `# @n8io/baseline-x` heading moved into the title. Throws
// when the README does not open with that heading. The sidebar order is the Package's row in the
// root README's table.
export const packagePageCreate = ({
	markdown,
	name,
	order,
}: PackagePageOptions): string => {
	const [heading = "", ...rest] = markdown.split("\n");
	const title = /^# (@n8io\/baseline-[\w-]+)$/.exec(heading)?.[1];
	if (title !== `@n8io/baseline-${name}`) {
		throw new Error(
			`packagePageCreate: packages/${name}/README.md must open with "# @n8io/baseline-${name}"`,
		);
	}

	return `${frontmatterCreate({ sidebar: { label: name, order }, title })}${rest.join("\n").trimStart()}`;
};
