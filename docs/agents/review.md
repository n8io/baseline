# Review

Read when you open, review or merge a pull request. [workflow.md](workflow.md) holds the caps; this page holds how a change is reviewed and why a merge needs no approval.

## Risk tiers

The tier is computed from the changed paths, highest wins: `pnpm pre-pr` prints it and `pr-tier` fails a body whose `## Risk tier` names a lower one (a higher one is fine). `scripts/pr-tier-rules.ts` holds the path table; the table below says what each tier needs. A High change also fills `## Why this is safe` in the body.

| Tier   | Changes                                                                                                                   | Needs before merge                                                                                                                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Low    | Docs, tests, comments                                                                                                     | Green `ci`. The author's own diff review.                                                                                                                                                                                |
| Medium | Package code, Template code (`apps/app`), scripts                                                                         | Low, plus a review subagent (Sonnet) on the diff, every finding fixed or answered, a changeset where a Package or the Template ships, and run evidence.                                                                  |
| High   | Auth, security, migrations, release, CI (`.github/workflows/`), agent config (`.claude/`, hooks, deny rules, `AGENTS.md`) | Medium, plus the PR body names why the change is safe. Auto-merge stays on: Nate decided on 2026-12-13 that no change waits for a human approval. A migration also shows the generated SQL and the rollback in the body. |

## Before merge, beyond green tests

- `ci` is green. Never merge red CI, retry a flake or skip a check; fix the root cause.
- The pull request body follows the template: tier (computed; `pr-tier` checks it, and a High change needs `## Why this is safe`), what and why, evidence, removed tests, explainer.
- Evidence is commands run with their output, not "tested". A UI change adds before and after screenshots in the body, never in git.
- A bug fix (title starts with 🐛 or 🚑) commits its failing test first, alone, and never edits that test afterwards; `pr-fix-test` fails otherwise unless the body names the path under `## Failing test changed` with the reason. A bug no test can reproduce (a workflow, a doc) says why under `## No failing test` instead. It runs from `main`'s copy.
- A test removed, moved out of the test pattern or thinned, or a changed Vitest `include`/`exclude`, is named by path under `## Removed tests` with the reason; `tests-weakened` fails for any file not named. `tests-weakened`, `pr-size` and the quality-floor check (`quality-base-run.ts`: ratchet counts, Stryker `break`, suppression comments) run from `main`'s copy, and the `ci` gate fails on a rerun.
- A diff over 1,500 changed non-generated lines is split first; `pr-size` fails above it.
- The `## Evidence` section holds a code block with a `$ command` line and its output; `pr-evidence` fails without both (it runs from the base commit and reads the live body, so edit the body and re-run the job).
- Every review thread is answered, and a deferred item is written down in the body.

Before opening a PR, start the body with `pnpm pr-body-draft --title <title> > body.md`: it fills in the computed tier, `## Why this is safe` for High, each weakened test under `## Removed tests` and the bug fix sections, and marks what you still write with `TODO`. Then run `pnpm pre-pr --title <title> --body-file body.md`: it runs the `pr-tier`, `pr-evidence`, `tests-weakened` and `pr-fix-test` checks on the file (and fails any left-over `TODO`), so a body fails there and not after the push. A re-run never turns `ci` green after a body edit (the gate reads the body at run start); push a commit.

## Pull requests from forks

A pull request from a fork must not run workflows with secrets until a maintainer has read it: GitHub's setting "Require approval for all external contributors" holds each run for approval ([Actions settings](https://github.com/n8io/baseline/settings/actions)). Agents cannot read that setting, so Nate confirms it once. Never approve a fork's workflow run that changes `.github/` before reading the change.

## Review your own diff first

The agent that wrote the change reads `git diff origin/main...HEAD` as a reviewer before asking anyone else, and runs `pnpm pre-pr`. Then a separate subagent (Sonnet, a fresh context) reviews the diff against the checklist below. Fix real findings; answer the rest in the body.

## Checklist for agent-prone defects

- Unhandled error paths: a rejected promise, a `Result` error, a missing row or an empty list the new code never meets.
- Config and env drift: a new variable missing from `.env.schema`, the Template's README or the render fixture; a value read from `process.env` outside `src/env`.
- Scope creep: files or behaviour the issue did not ask for; a refactor mixed into a fix.
- Test weakening: a deleted test, a looser assertion, a widened tolerance, a skip, or a test edited after the commit that proved the bug.
- Invented APIs: a function, option or flag that does not exist in the installed version; read its source, not its docs.
- Duplicated helpers: a new function that a Package or `packages/shared` already exports.
- A name that breaks the glossary ([CONTEXT.md](../../CONTEXT.md)), or a vendor name in a public contract.

Feedback that repeats becomes a lint rule or a test, never more prose here.

## Why zero required approvals

The main ruleset requires the `ci` gate and no approving review. Agents write all the code and a lone maintainer cannot read every change in time, so a required approval would be a click, not a review. The gate does the work: it needs every job, and fails on a failure, a cancel or an unexpected skip. Risk tiers (computed, not chosen) keep human attention where a mistake costs most (high tier), and the deterministic checks (lint, ratchets, `tests-weakened`, `pr-size`, `pr-tier`, `pr-fix-test`) catch what a tired reader misses. Squash-only merges keep `main` linear.
