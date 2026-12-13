---
"app": major
---

`app-ci.yml` gains four jobs in the `ci / gate` check: `audit` (`pnpm audit --audit-level high`), `dependency-review`, `zizmor` (policy in the new `.github/zizmor.yml`) and `dependency-exists`, which fails a pull request that adds a dependency that is not on npm, names a version that does not exist, or was first published less than `minimumReleaseAge` ago. A Project whose repository has no dependency graph enabled needs it turned on for `dependency-review`.
