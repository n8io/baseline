## Risk tier

<!-- The tier is computed from the changed paths: `pnpm pre-pr` prints it, and `pr-tier` fails a body that names a lower one. Start with Low, Medium or High; a higher tier than computed is fine. See docs/agents/review.md. -->

## Why this is safe

<!-- Only for a High tier change. Delete otherwise. -->

## What changed and why

<!-- One or two sentences, then the issue: Closes #N -->

## Evidence

<!-- Commands you ran, each as a `$ command` line in a code block, then its output (`pnpm check`, tests, `pnpm pre-pr`). UI change: before and after screenshots here, never in git. -->

## Removed tests

<!-- Delete this section if no test was removed or thinned. Otherwise name each test and why. -->

## Failing test changed

<!-- Delete this section unless this is a bug fix (🐛 or 🚑) that edits its failing test after the first commit. Otherwise name each test path, then why the first version was wrong. -->

## No failing test

<!-- Delete this section unless this is a bug fix (🐛 or 🚑) that no test can reproduce, such as a workflow or a doc. Otherwise say why. -->

## Explainer

<!-- Only for a significant change: the decision, the alternative you rejected and what a reader should check first. Delete if not needed. -->
