// The flags app-create reads: --name --description --owner --without --no-github --github-only.
import { argsParse } from "../apps/app/scripts/args.ts";
import { pieceIsKnown, pieceNames } from "../apps/app/scripts/pieces-names.ts";

export type AppCreateArgs = {
	description: string | null;
	// all: render, then GitHub. render: --no-github. github: --github-only.
	mode: "all" | "github" | "render";
	name: string | null;
	owner: string | null;
	// Pieces to remove at create time, in the order given, with no repeats.
	without: string[];
};

const usage = `Usage: pnpm app-create [--name <name>] [--description <text>] [--owner <owner>] [--without <pieces>] [--no-github] [--github-only]

  --name <name>         the Project's name
  --description <text>  what the Project is for
  --owner <owner>       the GitHub owner
  --without <pieces>    comma-separated Pieces to remove at create time
  --no-github           render only, no GitHub half
  --github-only         the GitHub half only, inside an existing render`;

type Flags = {
	description?: string | undefined;
	github: boolean;
	"github-only": boolean;
	name?: string | undefined;
	without?: string | undefined;
};

// Throws when two flags cannot go together.
const flagsConflictsCheck = (values: Flags): void => {
	if (values["github-only"] && !values.github) {
		throw new Error("--github-only and --no-github cannot go together");
	}
	if (values.without === "") throw new Error("--without needs Piece names");
	if (values["github-only"] && values.without !== undefined) {
		throw new Error(
			"--github-only renders nothing, so --without has no effect",
		);
	}
	if (
		values["github-only"] &&
		(values.name !== undefined || values.description !== undefined)
	) {
		throw new Error(
			"--github-only reads the name and description from the render it runs in",
		);
	}
};

// Returns undefined when argsParse has already said everything: --help, or a flag it refuses.
export const appCreateArgsRead = (
	args: string[],
): AppCreateArgs | undefined => {
	const parsed = argsParse({
		allowNegative: true,
		args,
		options: {
			description: { type: "string" },
			github: { default: true, type: "boolean" },
			"github-only": { default: false, type: "boolean" },
			name: { type: "string" },
			owner: { type: "string" },
			without: { type: "string" },
		},
		usage,
	});
	if (parsed === undefined) return undefined;
	const { values } = parsed;
	const without = [
		...new Set(
			(values.without ?? "")
				.split(",")
				.map((name) => name.trim())
				.filter((name) => name !== ""),
		),
	];
	const unknown = without.filter((name) => !pieceIsKnown(name));
	if (unknown.length > 0) {
		throw new Error(
			`--without names ${unknown.join(", ")}, which is not a Piece; the Pieces are ${pieceNames.join(", ")}`,
		);
	}
	flagsConflictsCheck(values);
	return {
		description: values.description ?? null,
		mode: values["github-only"] ? "github" : values.github ? "all" : "render",
		name: values.name ?? null,
		owner: values.owner ?? null,
		without,
	};
};
