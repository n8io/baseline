// Adds `entries` (indented lines) to the workspace's overrides block, or appends the block when
// there is none: pnpm refuses a second overrides key (ERR_PNPM_INVALID_SETTING).
export const workspaceOverridesAdd = (
	workspace: string,
	entries: string[],
): string => {
	const block = /^overrides:[ \t]*(?:#.*)?\r?\n/m;
	if (block.test(workspace)) {
		return workspace.replace(block, (key) => `${key}${entries.join("")}`);
	}
	if (/^overrides:/m.test(workspace)) {
		throw new Error(
			"pnpm-workspace.yaml has an overrides key that is not a block of lines",
		);
	}
	const ended = workspace === "" || workspace.endsWith("\n");
	return `${workspace}${ended ? "" : "\n"}overrides:\n${entries.join("")}`;
};
