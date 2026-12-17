---
"app": patch
---

The `tests-weakened` and `pr-size` jobs check out every blob. With `filter: blob:none` and credentials off, `git worktree add` of the base branch died on "could not read Username" as soon as a pull request changed many files, so a large Template upgrade failed `ci / tests-weakened`.
