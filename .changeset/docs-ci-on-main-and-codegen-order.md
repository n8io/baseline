---
"app": patch
---

The docs now say two things they left out. `ci` does not run on a merge to main, so `gh workflow run ci.yml --ref main` tests the squash commit (`docs/agents/dependency-updates.md`). `pnpm codegen` runs once after every Model of a setup, which writes one combined migration, and after each Model only when the Models ship in separate PRs (`docs/agents/context-create.md`). A Project gets this with `pnpm template-upgrade`.
