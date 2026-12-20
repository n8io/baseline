// pnpm template-feedback: reports a Template gap (a failure in what the Template rendered, not in
// the Project's own code) to n8io/baseline as an issue carrying the Template release and Pieces.
// It prints the issue unless --create is given; it sends no Project name, description or code.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { argsParse } from "./args.ts";
import { pieceSettingsRead } from "./pieces-settings.ts";
import { processRun } from "./process-run.ts";
import { templateFeedbackBodyCreate } from "./template-feedback-body.ts";

const usage = `Usage: pnpm template-feedback --title <text> --failing <command or CI run URL> --expected <text> --actual <text> [--create]

Reports a Template gap to n8io/baseline. Without --create it prints the issue and sends nothing.

  --title <text>    one line naming the gap
  --failing <text>  the command that failed, or the CI run URL
  --expected <text> what should have happened
  --actual <text>   what happened, with the error output
  --create          file the issue (needs a signed-in gh)
  -h, --help        this help`;

const repository = "n8io/baseline";

const main = () => {
	const parsed = argsParse({
		options: {
			actual: { type: "string" },
			create: { type: "boolean" },
			expected: { type: "string" },
			failing: { type: "string" },
			title: { type: "string" },
		},
		usage,
	});
	if (parsed === undefined) return;
	const { actual, create, expected, failing, title } = parsed.values;
	if (!actual || !expected || !failing || !title) {
		console.error(
			`--title, --failing, --expected and --actual are required.\n\n${usage}`,
		);
		process.exitCode = 1;
		return;
	}
	const directory = process.cwd();
	const body = templateFeedbackBodyCreate({
		actual,
		expected,
		failing,
		piecesKept: pieceSettingsRead(directory).kept,
		release: (
			JSON.parse(readFileSync(join(directory, ".template.json"), "utf8")) as {
				release: string;
			}
		).release,
		title,
	});
	if (!create) {
		console.log(`${title}\n\n${body}`);
		return;
	}
	const issue = processRun({
		args: [
			"api",
			`repos/${repository}/issues`,
			"-f",
			`title=Template feedback: ${title}`,
			"-f",
			`body=${body}`,
			"-f",
			"labels[]=template-feedback",
			"--jq",
			".html_url",
		],
		command: "gh",
	});
	console.log(issue.trim());
};

if (import.meta.main) main();
