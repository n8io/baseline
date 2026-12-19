# Agent workflow

Caps, Sessions, Ask first and Never are by hand today; CI's `ci` gate and the lint rules already block a skipped or failing check.

How an agent works in baseline. [AGENTS.md](../../AGENTS.md) holds the short tiers; this page holds the detail. Each rule names what checks it; a rule marked "by hand" has no check yet.

## Always

| Rule                                                                                                                                                                                                                    | Checked by                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Plan first for any task touching more than one file or deciding more than one thing (#976). Put the plan in the issue or [docs/architecture/progress.md](../architecture/progress.md); a fresh session resumes from it. | by hand                                                                              |
| A bug fix starts with a committed failing test that reproduces the bug. After that commit you do not edit that test; if it is wrong, say why in the PR (#976).                                                          | `pr-fix-test` (a 🐛 or 🚑 title: first commit is test files only, none edited later) |
| Before starting an issue, check that no open pull request names it and that nobody else has claimed it (`in-progress` label); if one does, stop and say so.                                                             | `pnpm kickoff` exits 1 when an open PR names the issue (claims stay by hand)         |
| Run the changed code before saying done: the dev server and `pnpm --filter app api-smoke` for an endpoint, `pnpm --filter app ui-shot` for a page, or the script itself.                                                | by hand                                                                              |
| Run `pnpm pre-pr` before opening a PR; a review subagent (Sonnet) reads the diff first.                                                                                                                                 | `pnpm pre-pr` checks size and changeset; the review is by hand                       |
| Review feedback that repeats becomes a lint rule (`apps/app/lint-plugins/*.grit`) or a test, never more prose (Nate, 2026-11-22: deterministic over judgment).                                                          | by hand                                                                              |

Fast checks beyond lint run as root tests: skills are manual only (`test/skills-manual-only.test.ts`), the task issue form's required fields, the dependabot cooldown, route modules listed in `routes.ts`, the pieces, `model-create` options and architecture rules the docs name (`test/piece-docs.test.ts`, `test/model-option-docs.test.ts`, `test/architecture-rule-docs.test.ts`), and a Package's JSDoc, exact pins, metric names and `TypeError` messages (`test/package-jsdoc.test.ts`, `test/dependencies-allowed.test.ts`, `test/package-metrics.test.ts`, `test/package-type-errors.test.ts`). Rules left by hand need judgment (plan quality, review, caps, model choice).

## Branch updates and CI reruns

The main ruleset does not require a branch to be up to date (`strict_required_status_checks_policy` is false), and a `pull_request` run tests the merge of the branch with main anyway. CI runs once per push; a newer push to the same branch cancels the older run.

- Do not merge or rebase main into a PR branch as a reflex. Not when main moved, not when a ratchet moved, not to retry a red run. Each push starts a full CI run and cancels the one in flight.
- Update the branch only when GitHub reports a conflict, or when the diff needs a change that landed on main. Batch the update with the next real commit when you can.
- A PR-body check (`pr-evidence`, `tests-weakened`) reads the body when the run starts and an edit starts no run, so write `## Evidence` and `## Removed tests` into the body before the first push (`pnpm pre-pr --body-file <path>` runs the `pr-tier` and `pr-evidence` checks on the file); fixing it afterwards costs a real push.
- A rerun never turns the `ci` gate green. A failed run is a real failure: fix the cause and push. If a run was cancelled by infrastructure, push the next real commit; do not push an empty one.
- `quality-ratchet.json` only fails a PR when a count rises. A count that falls needs no edit in the PR; lower the floor with `pnpm quality:write` in a cleanup PR.
- GitHub merge queue (one test of the merge result) is for organization-owned repositories only; n8io/baseline is owned by a personal account, so it cannot be used until the repository moves to an organization.

## Caps

| Cap                                               | What to do at it                                                                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 3 CI-fix rounds on one failure                    | Stop. Hand to Nate with the failing job link, what each round changed and your best guess. Never skip, retry or weaken the check. |
| 2 failed corrections on the same point            | Stop; start a fresh session from the plan in the issue.                                                                           |
| An unattended run                                 | States its turn cap and its stop condition in its first message, and stops there.                                                 |
| A PR over about 1,500 changed non-generated lines | Stop and propose a split.                                                                                                         |

## Sessions

- One worktree and one branch per agent (`git worktree add`); never share a checkout.
- Use a subagent for independent work (a search, a review, one package) and take back a condensed result, not its transcript.
- Cheapest model that does the step well: Haiku for search and mechanical edits, Sonnet for normal work and review, Opus 5.5 only for hard design or debugging. Never Fable (Nate, 2026-11-20: token usage must come down).
- An unclear requirement: interview the requester, write the spec into the issue, then start a fresh session from it.

## Ask first

Stop and ask when any of these is true. The Template's own list is in [apps/app/AGENTS.md](../../apps/app/AGENTS.md#stop-and-ask).

- A new dependency, or a new pattern for something that already has one. A small utility written in the repo and fully tested beats a new dependency; a dependency is for what is hard to get right (crypto, parsing, protocols).
- A hard rule, its check, a budget or a ruleset would change.
- A glossary term is new or changes meaning.
- The change is breaking for a Package's public contract (it ships; there are no consumers yet, so it needs no deprecation, but say so in the PR).
- A requirement is unclear after you have read the issue and the code.

Ask once, in one or two plain sentences, as a decision card where your harness has one.

## Never

- Skip, disable or weaken a test, lint rule or CI job to get green; retry a flake instead of fixing its cause (Nate, 2026-11-28: no flaky tests tolerated).
- Merge with a red or cancelled check, or bypass a ruleset (`ci` is the required gate; Nate, 2026-11-29, and the `ci` job in #788).
- Edit the failing test you committed for a bug fix.
- Commit a secret, a screenshot, a GIF or a video (Nate, 2026-11-26: evidence goes in PR descriptions).
- Force-push or rewrite history on a branch someone else owns.

## Code and output

- No legacy patterns are kept: every pattern in the repo is the current one, so copy any. When one must linger during a migration, mark it `// legacy: do not copy, see #<issue>` and give its replacement; `test/legacy-marker.test.ts` fails on any other wording.
- A file re-exports only as a Package entry point (`src/index.ts` and its subpaths) or a bounded context's `index.ts`. A re-export elsewhere hides where a name lives from grep: the `re-export` lint rule (`apps/app/lint-plugins/re-export.grit`) fails it. Seven facades that split big files are exempt in `biome.json` and carry a `legacy` marker, until #999 removes them; a new subpath entry point is added to the exemption list.
- Output is short on success and complete on failure: Vitest picks its `minimal` reporter for an agent, and Biome and tsc print nothing when clean. For a long command, redirect everything to a log file (`pnpm test > /tmp/test.log 2>&1`) and read the tail only on failure.

## Reserved for humans

Hand these to Nate with a direct link to the exact page; do not attempt them.

- Secrets and their stores (Infisical), 2FA and device codes.
- GitHub App permission grants and ruleset or repository-setting writes.
- Anything in production: deploys, data changes, DNS, billing.
- First publish of a new Package to npmjs (trusted publisher setup).
