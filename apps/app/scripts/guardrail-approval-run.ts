// Maintainer script: runs from the base branch's copy, so a pull request cannot relax the check it is judged by.
// Fails when the pull request touches a path in guardrail-paths.json (read from the base ref) and the approver has
// no approval on the head commit. Usage: node scripts/guardrail-approval-run.ts --approver <login> --base origin/main
//   --head <sha> --paths guardrail-paths.json --pull <number> --repository <owner/name>. Needs git history and `gh`.
// Exit code 0: no guardrail path touched, or approved. 1: approval missing.
import { execFileSync } from "node:child_process";
import { argsParse } from "./args.ts";
import {
	type GuardrailReview,
	guardrailApprovalIsGiven,
} from "./guardrail-approval-is-given.ts";
import { guardrailPathsMatch } from "./guardrail-paths-match.ts";

const git = (args: string[]): string =>
	execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });

// The patterns on the base ref; a pull request that adds the file has none there yet and uses its own, once.
const patternsRead = ({
	base,
	head,
	paths,
}: {
	base: string;
	head: string;
	paths: string;
}) => {
	let text: string;
	try {
		text = git(["show", `${base}:${paths}`]);
	} catch {
		text = git(["show", `${head}:${paths}`]);
	}
	return JSON.parse(text) as string[];
};

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: {
			approver: { type: "string" },
			base: { default: "origin/main", type: "string" },
			head: { type: "string" },
			paths: { default: "guardrail-paths.json", type: "string" },
			pull: { type: "string" },
			repository: { type: "string" },
		},
		usage:
			"Usage: node scripts/guardrail-approval-run.ts --approver <login> --head <sha> --pull <number> --repository <owner/name> [--base <ref>] [--paths <file>]",
	});
	const { approver, base, head, paths, pull, repository } = args?.values ?? {};
	// Fails closed: a missing argument must never read as "nothing to approve".
	if (
		args === undefined ||
		approver === undefined ||
		head === undefined ||
		pull === undefined ||
		repository === undefined
	) {
		process.exitCode = 1;
	} else if (
		args !== undefined &&
		approver !== undefined &&
		head !== undefined &&
		pull !== undefined &&
		repository !== undefined
	) {
		const files = git([
			"diff",
			"--name-only",
			"-z",
			"--no-renames",
			`${base}...${head}`,
		])
			.split("\0")
			.filter(Boolean);
		const touched = guardrailPathsMatch({
			files,
			patterns: patternsRead({
				base: base ?? "origin/main",
				head,
				paths: paths ?? "",
			}),
		});
		if (touched.length === 0) {
			console.log("No guardrail path changed: no approval needed.");
		} else {
			const reviews = (
				JSON.parse(
					execFileSync(
						"gh",
						[
							"api",
							"--paginate",
							"--slurp",
							`repos/${repository}/pulls/${pull}/reviews?per_page=100`,
						],
						{ encoding: "utf8", maxBuffer: 1 << 28 },
					),
				) as GuardrailReview[][]
			).flat();
			if (guardrailApprovalIsGiven({ approver, head, reviews })) {
				console.log(`${approver} approved ${head}.`);
			} else {
				for (const file of touched) console.log(`guardrail: ${file}`);
				console.log(
					`fail: this pull request changes guardrail paths and ${approver} has not approved ${head}. ${approver} approves with an approving review, or, on their own pull request, a review whose body is \`approve\`. A push needs a new approval.`,
				);
				process.exitCode = 1;
			}
		}
	}
}
