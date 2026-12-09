// A page's frontmatter block. Each value is JSON, which is also valid YAML, so quotes and colons in a
// title never break the page.
export const frontmatterCreate = (
	fields: Readonly<Record<string, string | number | boolean | object>>,
): string =>
	[
		"---",
		...Object.entries(fields).map(
			([key, value]) => `${key}: ${JSON.stringify(value)}`,
		),
		"---",
		"",
	].join("\n");
