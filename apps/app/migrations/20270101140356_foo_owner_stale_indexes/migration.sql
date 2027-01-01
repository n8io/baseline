-- migration-lint-allow: index-lock foo is the Template example context, with no large deployed table
CREATE INDEX "foo_created_by_created_at_id_idx" ON "foo"."foo" ("created_by","created_at","id");--> statement-breakpoint
CREATE INDEX "foo_updated_at_unarchived_idx" ON "foo"."foo" ("updated_at") WHERE ("archived_at" is null);