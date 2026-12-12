// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Files that never count toward a pull request's size: lockfiles, changelogs, SVGs, changesets and generated
// output (the SDK client, `env.d.ts`, the OpenAPI document).
export const prSizeExcluded =
	/(^|\/)(pnpm-lock\.yaml|CHANGELOG\.md)$|\.svg$|^apps\/app\/src\/env\.d\.ts$|^\.changeset\/(?!README).+\.md$|^apps\/app\/clients\/sdk\//;
