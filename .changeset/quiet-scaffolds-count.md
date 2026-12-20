---
"app": patch
---

`pr-size` no longer counts what `pnpm context-create`, `pnpm model-create` and `pnpm codegen` write: the files they create under `src/contexts/<context>/` and `src/ui/routes/`, and a migration's `migration.sql` and `snapshot.json`. A Project's first Model pull request can now pass; hand edits to those files, and any new file that fits none of the listed shapes in `scripts/pr-size-generated.ts`, still count toward the 1,500 limit. A Project gets this with `pnpm template-upgrade` (the guard runs from its base branch's copy).
