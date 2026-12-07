// Squash is the only way a pull request merges, and a merged branch goes away, which is what the
// ruleset's pull request rule allows.
export const mergeSettingsCall = (repository: string) => [
	"api",
	"--method",
	"PATCH",
	`repos/${repository}`,
	"-F",
	"allow_squash_merge=true",
	"-F",
	"allow_merge_commit=false",
	"-F",
	"allow_rebase_merge=false",
	"-F",
	"delete_branch_on_merge=true",
];
