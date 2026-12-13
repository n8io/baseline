---
"app": major
---

The `tests-weakened` and `pr-size` jobs run the base branch's copy of their scripts, so a pull request cannot relax the guard that checks it. A `## Removed tests` section excuses only the files it names (by path), a test file renamed out of the test pattern counts as deleted, and a changed Vitest `include` or `exclude` is flagged. The `ci / gate` job fails on any rerun (`run_attempt` above 1): push a fix instead of retrying.
