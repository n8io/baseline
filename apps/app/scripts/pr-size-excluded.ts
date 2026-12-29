// Template script: part of the agent workflow every Project starts with.
// Files that never count toward a pull request's size: lockfiles, changelogs, SVGs, changesets and generated
// output (the SDK client, `env.d.ts`, the OpenAPI document).
// Baseline runs this copy too, from its repo root, hence the optional `apps/app/`.
export const prSizeExcluded =
	/(^|\/)(pnpm-lock\.yaml|CHANGELOG\.md)$|\.svg$|^(apps\/app\/)?src\/env\.d\.ts$|^\.changeset\/(?!README).+\.md$|^(apps\/app\/)?clients\/sdk\//;
