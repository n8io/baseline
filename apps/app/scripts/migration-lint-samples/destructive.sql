-- A sample the linter must fail: each statement breaks a rule. migration-lint.test.ts reads it.
ALTER TABLE "foo"."foo" ADD COLUMN "owner" text NOT NULL;--> statement-breakpoint
CREATE INDEX "foo_owner_idx" ON "foo"."foo" ("owner");--> statement-breakpoint
UPDATE "foo"."foo" SET "owner" = 'nobody';--> statement-breakpoint
DELETE FROM "foo"."bar";
