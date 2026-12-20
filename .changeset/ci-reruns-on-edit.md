---
"app": patch
---

The Template's `ci.yml` also runs when a pull request is edited, so adding `## Removed tests` to the body reruns `tests-weakened` without a push. An edit cancels a run in progress for that branch. A Project gets this with `pnpm template-upgrade`.
