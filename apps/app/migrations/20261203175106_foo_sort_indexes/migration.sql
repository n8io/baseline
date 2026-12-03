CREATE INDEX "bar_foo_id_created_at_id_idx" ON "foo"."bar" ("foo_id","created_at","id");--> statement-breakpoint
CREATE INDEX "foo_name_c_id_idx" ON "foo"."foo" ("name" COLLATE "C","id");--> statement-breakpoint
CREATE INDEX "foo_created_at_id_idx" ON "foo"."foo" ("created_at","id");--> statement-breakpoint
CREATE INDEX "foo_updated_at_id_idx" ON "foo"."foo" ("updated_at","id");