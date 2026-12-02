export const semgrepRulePathsRead = (input: {
	ids: string[];
	tree: string[];
}): string[] => {
	const files = new Set(input.tree);
	const paths = input.ids.map((id) => {
		const stem = id.split(".").slice(0, -1).join("/");
		const path = [`${stem}.yaml`, `${stem}.yml`].find((file) =>
			files.has(file),
		);
		if (!path) throw new Error(`no rule file in semgrep-rules for ${id}`);
		return path;
	});
	return [...new Set(paths)].sort();
};
