// Makes the ruleset on a repository match the one app-create puts on a new Project.
import { type Ruleset, rulesetBodyCreate } from "./ruleset-body-create.ts";
import { rulesetChangesFind } from "./ruleset-changes-find.ts";

type Gh = (args: string[], input?: string | undefined) => string;

// Makes the ruleset named ci match rulesetBodyCreate(): creates it when missing, updates it when
// it differs (and says what changed), and makes no write when it already matches.
export const rulesetReconcile = ({
	gh,
	repository,
}: {
	gh: Gh;
	repository: string;
}): string => {
	const wanted = rulesetBodyCreate();
	const path = `repos/${repository}/rulesets`;
	const listed = JSON.parse(gh(["api", `${path}?includes_parents=false`])) as {
		id: number;
		name: string;
	}[];
	const found = listed.find(({ name }) => name === wanted.name);
	if (found === undefined) {
		gh(
			["api", "--method", "POST", path, "--input", "-"],
			JSON.stringify(wanted),
		);
		return `Created the ${wanted.name} ruleset on ${repository}`;
	}
	const current = JSON.parse(gh(["api", `${path}/${found.id}`])) as Ruleset;
	const changes = rulesetChangesFind({ current, wanted });
	if (changes.length === 0)
		return `${repository} already has the ${wanted.name} ruleset as wanted`;
	gh(
		["api", "--method", "PUT", `${path}/${found.id}`, "--input", "-"],
		JSON.stringify(wanted),
	);
	return `Updated the ${wanted.name} ruleset on ${repository}: ${changes.join(", ")}`;
};
