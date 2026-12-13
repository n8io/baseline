// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Finds the open pull requests that already name an issue, so a second thread never starts on it.
import { execFileSync } from "node:child_process";

export type KickoffOpenPull = {
	body: string | null;
	html_url: string;
	number: number;
	title: string;
};

const regexpEscape = (text: string) =>
	text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A pull request names the issue as `#N` (not part of a longer number, a word or a path) or `owner/repo#N`.
export const kickoffOpenPullsFind = (
	pulls: readonly KickoffOpenPull[],
	{ issue, repo }: { issue: number; repo: string },
): KickoffOpenPull[] => {
	const pattern = new RegExp(
		`(?<![\\w/&])#${issue}(?!\\d)|(?<![\\w/])${regexpEscape(repo)}#${issue}(?!\\d)`,
		"i",
	);
	return pulls.filter((pull) =>
		pattern.test(`${pull.title}\n${pull.body ?? ""}`),
	);
};

// The open pull requests of a repository, from the GitHub REST API through the gh CLI.
export const kickoffOpenPullsRead = (repo: string): KickoffOpenPull[] =>
	JSON.parse(
		execFileSync(
			"gh",
			[
				"api",
				"--paginate",
				"--slurp",
				`repos/${repo}/pulls?state=open&per_page=100`,
			],
			{ encoding: "utf8", maxBuffer: 1 << 26 },
		),
	).flat();
