# Review

Read when you open, review or merge a pull request. [workflow.md](workflow.md) holds the caps; this page holds how a change is reviewed and why a merge needs no approval.

## Risk tiers

The author names the tier in the pull request template. A change touching more than one tier takes the highest.

| Tier   | Changes                                                                                                                   | Needs before merge                                                                                                                                                                                                                                                                                                               |
| ------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Low    | Docs, tests, comments                                                                                                     | Green `ci`. The author's own diff review.                                                                                                                                                                                                                                                                                        |
| Medium | Package code, Template code (`apps/app`), scripts                                                                         | Low, plus a review subagent (Sonnet) on the diff, every finding fixed or answered, a changeset where a Package or the Template ships, and run evidence.                                                                                                                                                                          |
| High   | Auth, security, migrations, release, CI (`.github/workflows/`), agent config (`.claude/`, hooks, deny rules, `AGENTS.md`) | Medium, plus Nate reads the diff and approves before merge. The `guardrail-approval / approval` check enforces it for the paths in `guardrail-paths.json`: it fails until Nate approves the head commit, and auto-merge stays on and merges once he does. A migration also shows the generated SQL and the rollback in the body. |

## Guardrail approval

A pull request that changes a path in [guardrail-paths.json](../../guardrail-paths.json) (workflows, `.claude/`, hooks, guard scripts, ratchets, lint rules, migrations, agent docs) fails `guardrail-approval / approval` until the owner approves the head commit; any other pull request passes at once. Agents open pull requests as the owner, and GitHub refuses an author's approval of their own pull request, so a review whose body is `approve` counts too. A push needs a new approval, and a later changes-requested or dismissed review withdraws it. The approval re-runs this check alone (`pull_request_review`), and auto-merge then merges. The script and the path list are read from the base branch, so a pull request cannot relax them on itself. A Project gets the same check from its `guardrail-approval.yml`, with the repository owner as approver.

## Before merge, beyond green tests

- `ci` is green. Never merge red CI, retry a flake or skip a check; fix the root cause.
- The pull request body follows the template: tier, what and why, evidence, removed tests, explainer.
- Evidence is commands run with their output, not "tested". A UI change adds before and after screenshots in the body, never in git.
- A test removed, moved out of the test pattern or thinned, or a changed Vitest `include`/`exclude`, is named by path under `## Removed tests` with the reason; `tests-weakened` fails for any file not named. `tests-weakened`, `pr-size` and the quality-floor check (`quality-base-run.ts`: ratchet counts, Stryker `break`, suppression comments) run from `main`'s copy, and the `ci` gate fails on a rerun.
- A diff over 1,500 changed non-generated lines is split first; `pr-size` fails above it.
- The `## Evidence` section holds a code block with the command output; `pr-evidence` fails without it (it runs from the base commit and reads the live body, so edit the body and re-run the job).
- Every review thread is answered, and a deferred item is written down in the body.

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

The main ruleset requires the `ci` gate and `guardrail-approval / approval`, and no approving review count: only a change to a guardrail path waits for Nate. Agents write all the code and a lone maintainer cannot read every change in time, so a required approval would be a click, not a review. The gate does the work: it needs every job, and fails on a failure, a cancel or an unexpected skip. Risk tiers keep human attention where a mistake costs most (high tier), and the deterministic checks (lint, ratchets, `tests-weakened`, `pr-size`) catch what a tired reader misses. Squash-only merges keep `main` linear.
