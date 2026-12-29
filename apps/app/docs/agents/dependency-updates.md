# Walkthrough: dependency updates

Read when adding a dependency, handling a Dependabot pull request, a major update or a security alert, or when someone asks to be walked through how updates land. To start one, ask your agent: "Walk me through this dependency update with docs/agents/dependency-updates.md."

## How to guide

- Take one step at a time. Say what the step does and why, show the command, and run it only after the person says go.
- After each step, show what changed and how to tell it worked. Stop at the first failure and explain it before you try anything else.
- Ask before merging a major update: it is the one kind a person decides on.
- End by summarising what was updated and anything left for later.

## Adding a dependency

Adding one is a stop-and-ask (`AGENTS.md`). Every runtime dependency (`dependencies`, `peerDependencies`, `optionalDependencies`) also needs an entry in `dependencies-allowed.json`: its name and a one-line reason, such as `"pg": "the Postgres driver"`. `dependencies-allowed.test.ts` fails on one without, and on an entry no runtime dependency uses (a devDependency entry is the exception, and only to quote its git, URL or `jsr:` spec). Only an established, industry-standard library qualifies, and never a second one for a job a listed one does (a retry helper, a Result type, another schema library). `@n8io/baseline-*` packages need no entry; `pnpm piece-remove` drops a removed piece's entries, and removing `ui` adds `@hono/node-server`. A version update changes no entry. A git, GitHub, URL or `jsr:` spec, in any dependency section, is refused unless its reason quotes the spec in backticks. `lucide-react` is pre-approved, so a shadcn/ui component that brings it needs no question: add `"lucide-react": "icons for shadcn/ui components (ui)"`.

## Steps

1. **How updates arrive.** Read `.github/dependabot.yml` with the person. Dependabot checks weekly and proposes only releases at least 7 days old; security updates skip that wait. pnpm's `minimumReleaseAge` in `pnpm-workspace.yaml` still holds every install back one day, so a release hijacked on day zero never lands.
2. **Sort the PR.** Minor and patch updates come grouped in one PR; each major is its own PR; `@n8io/baseline-*` updates come grouped and skip the 7-day wait.
3. **Minor and patch.** CI runs the required `ci / gate` check, then the `automerge` job squash-merges the PR. A GitHub Actions update is the exception: it waits for a person to merge, because workflows hold the release key and npm publishing. Nothing to do unless a check fails; if one does, find the update that broke it and fix the code or hold that update back.
4. **Major.** Read the release notes and the breaking changes with the person, check out the branch, apply what the notes require, commit, and run `pnpm run ci`. Merge by squash once green, after the person agrees.
5. **A major of `app-ci.yml`.** Dependabot proposes moving `.github/workflows/ci.yml` to the next `app-ci.yml@v<major>`. A new major can add a check that can fail, or add, rename or remove a required check; read the Template changelog, do any step it says comes first (such as moving the ruleset), and take the matching `pnpm template-upgrade` ([walkthrough](template-upgrade.md)) before merging this PR.
6. **A security alert.** Dependabot opens a PR for a direct dependency. For an indirect one it usually ends with `security_update_not_possible`; `.github/workflows/security-fix.yml` covers those each day: it runs `pnpm audit --fix update`, then `pnpm audit --fix override` for what a parent's range blocks, and opens a PR that merges itself when CI passes. Overrides shaped `name@<range>` are that job's: each run drops them and adds back only those still needed. An advisory with no patched release opens a `security` issue; that is a person's decision (drop or replace the dependency, or accept it in `auditConfig.ignoreGhsas` with a why-comment). The job needs the App in the workflow's header; until it is set, fix by hand the same way.
7. **No release.** Update PRs carry no changeset, so they publish nothing and tag nothing.

## When app-ci.yml moves under an open pull request

Each Template release moves the `app-ci.yml@v<major>` tag. Re-running failed jobs, or one job, keeps the workflow version of the first attempt; to get the moved tag, re-run all jobs, merge main into the branch, or push a commit (on a Dependabot PR, comment `@dependabot rebase`). A `workflow_dispatch` run does not clear a cancelled required check on the pull request.

`ci` runs on pull requests, nightly and by hand, never on a merge to main, so a squash commit is untested until you run it: `gh workflow run ci.yml --ref main`.

## Semgrep rules

`ci / sast` (one of the jobs `ci / gate` waits for) scans with a pinned snapshot of Semgrep's packs, fetched from github.com at scan time (never semgrep.dev), that only a baseline maintainer moves, so a new upstream rule never fails a pull request on its own and Dependabot does not move it; a Project gets a new snapshot, with any fixes it needs, in an `app-ci.yml` release.

## Supply-chain checks

Four jobs of `app-ci.yml` (all part of `ci / gate`) guard what gets installed. `audit` runs `pnpm audit --audit-level high` over the lockfile, dev dependencies included; `security-fix.yml` fixes findings on its own (step 6). `dependency-review` checks a pull request's dependency changes against the advisory database (it needs the repository's dependency graph on). `dependency-exists` runs `scripts/dependency-exists-run.ts`: a dependency a pull request adds to any `package.json`, or a catalog entry or `overrides` value it adds to `pnpm-workspace.yaml`, must be on npm, a pinned version must exist, and the package must have been first published longer ago than `minimumReleaseAge`, so a name an agent invented or a typo-squat fails before it is installed (`minimumReleaseAgeExclude` names skip the age rule). pnpm ignores `overrides`, `resolutions` and `pnpm.overrides` in a `package.json`, so it does not read those. It runs the base branch's copy of the script. `zizmor` lints `.github/workflows` with the policy in `.github/zizmor.yml`; baseline's own reusable workflows are pinned by their `v<major>` tag there, everything else by hash.
