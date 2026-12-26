-- migration-lint-allow: index-lock foo is the Template's example table, never in a Project, so no live table is locked.
CREATE INDEX "foo_created_by_idx" ON "foo"."foo" ("created_by");