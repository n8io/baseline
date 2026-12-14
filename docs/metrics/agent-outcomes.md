# Agent outcomes

Whether a change to the agent harness (`AGENTS.md`, `docs/agents/`, `.claude/`, `scripts/kickoff.ts`) helps is read from merged pull requests, not from what an agent says about its own speed.

**These numbers, not self-reported speedups, are the evidence for harness changes.** A pull request that changes the harness cites the before → after rows from `pnpm agent-outcomes`.

## Metrics

Every definition lives in [`scripts/agent-outcomes-metrics.ts`](../../scripts/agent-outcomes-metrics.ts), with a fixture test per metric.

- PRs merged: pull requests merged to `main` that week.
- Agent-authored: share with a Claude trailer or "Generated with Claude Code" in the body.
- CI first-run failure: share whose first non-cancelled `ci.yml` run failed or was rerun.
- CI rounds per PR: mean of `ci.yml` run attempts per pull request, cancelled runs included (each is a push).
- Reverted: share a later PR titled "Revert …" names by number or title.
- Fixed within 7d: share followed within 7 days by a fix PR that lands mostly in the same files.
- Lead time p50 (min): minutes from open to merge, nearest-rank p50 (as are the size percentiles).
- Size p50 / p90 (lines): changed lines, without lockfiles, changelogs and changesets.

## Run it

```sh
pnpm agent-outcomes --weeks 8
```

It prints the weekly table and, for each harness change, the 2 weeks before → after. A week marked `*` is provisional: reverts and fixes can still land.

## Weekly log

The `agent-outcomes` workflow runs on Mondays, writes the report to the job summary and opens a pull request from the release App (so the PR gets CI checks and no new secret is needed) that appends the latest settled week below: the one that ended at least 7 days ago, so its reverts and follow-up fixes have landed.

| Week       | PRs merged | Agent-authored | CI first-run failure | CI rounds per PR | Reverted | Fixed within 7d | Lead time p50 (min) | Size p50 (lines) | Size p90 (lines) |
| ---------- | ---------: | -------------: | -------------------: | ---------------: | -------: | --------------: | ------------------: | ---------------: | ---------------: |
| 2026-11-30 |         55 |            78% |                  29% |              2.5 |       0% |             11% |                  10 |               49 |              955 |
