# Keeping the harness fresh

The harness is everything an agent reads or runs besides the code: [AGENTS.md](../../AGENTS.md), [CONTEXT.md](../../CONTEXT.md), `docs/agents/`, hooks and lint rules. A rule that compensated for one model's weakness becomes dead weight on the next. Prune on purpose.

## When the model changes

Run this when the default model in a harness changes (a new model id, or a new tier of the same family).

1. **Baseline.** Run `pnpm quality:measure` on main and keep the numbers. Once the outcome report ([#967](https://github.com/n8io/baseline/issues/967)) exists, run it too (PRs merged, CI-fix rounds, reverts, tokens per PR); until then `quality:measure` and step 3's outcomes are the comparison. Write the baseline into the PR description.
2. **Prune.** For every line in `AGENTS.md` and `docs/agents/`, ask whether the new model gets it right without the line. Delete the lines it does. A line a check already enforces (lint rule, test, CI job) is deleted from prose.
3. **Re-test.** Give the new model three recent closed issues of different sizes, with the pruned harness, and no hints. Compare the outcome report against the baseline.
4. **Record.** Add one dated line to the log below: the model, what was pruned, the before and after numbers. A line you pruned that the new model then got wrong comes back, with its source.
5. **Report** anything kept only because you could not test it as a `harness` issue (below).

## Model change log

None yet. Newest first: date, model, lines pruned, before and after numbers.

## Harness backlog

Work on the harness itself carries the `harness` label: rules to prune on the next model change, rules with no source, checks that should replace a prose rule. File it as an issue rather than editing a rule in passing. Open: <https://github.com/n8io/baseline/issues?q=is%3Aopen+label%3Aharness>.

## Every rule names its source

A rule with no reason cannot be pruned safely. Each rule in [workflow.md](workflow.md) ends with the PR, issue or incident that produced it; a new rule does the same. A rule whose source is a person's standing instruction says who and when. A rule you cannot source is a candidate for pruning.

## Context budget

What loads on every task is `AGENTS.md` plus each `@` import (today `CONTEXT.md`). `test/agent-docs-context.test.ts` caps the combined size and prints the token estimate (bytes divided by four). Raise the cap only with a reason in the PR; a task-specific rule goes in `docs/agents/` and a `Read when` link instead.

## Libraries

[libraries.md](libraries.md) holds the stack's versions and each library's `llms.txt` or official docs. Agents read it before using a library newer than their training. A test fails when a version drifts.

## Prompt style

Kickoff style (a goal with acceptance, or numbered steps) is untested: no outcome data yet. Until the outcome report has runs of both, write a goal and its acceptance, and add steps only where order matters.
