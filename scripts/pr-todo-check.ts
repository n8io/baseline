// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// A body drafted by `pnpm pr-body-draft` marks each line left to the author with `TODO`; none may reach the pull request.
export const prTodoCheck = (body: string): string[] =>
	body
		.split("\n")
		.filter((line) => /\bTODO\b/.test(line))
		.map(
			(line) => `the body still has a draft line to fill in: ${line.trim()}`,
		);
