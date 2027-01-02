---
"app": minor
---

A Project takes new Template releases by itself. `.github/workflows/template-upgrade.yml` runs `pnpm template-upgrade` each day and opens a pull request; one in the same major merges itself once `ci / gate` passes. A new major waits for its changelog steps; that, a conflict, a failed check or a `.github` file the Project changed too keeps one `template-upgrade` issue open. It needs the App `security-fix.yml` uses, with Workflows write too, auto-merge allowed in the repository settings and a ruleset that requires `ci / gate`, and stays off until `UPGRADE_APP_CLIENT_ID` is set. A Project that already has a workflow of its own at that path gets a conflict in it: take the Template's, with `auto-merge: false` if a check of its own must pass first.

`pnpm template-upgrade --merge-only` merges a release and resolves the lockfile, but installs, formats, checks and tests nothing.
