-- A sample the linter must fail: each statement breaks a rule. migration-lint.test.ts reads it.
ALTER TABLE "foo"."foo" ADD COLUMN "owner" text NOT NULL;--> statement-breakpoint
CREATE INDEX "foo_owner_idx" ON "foo"."foo" ("owner");--> statement-breakpoint
UPDATE "foo"."foo" SET "owner" = 'nobody';--> statement-breakpoint
DELETE FROM "foo"."bar";--> statement-breakpoint
ALTER TABLE "foo"."foo" ADD CONSTRAINT "foo_owner_key" UNIQUE("owner");--> statement-breakpoint
ALTER TABLE "foo"."foo" ALTER COLUMN "owner" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "foo"."foo" ALTER COLUMN "name" SET DATA TYPE varchar(80);--> statement-breakpoint
ALTER TABLE "foo"."foo" ALTER "name" TYPE text;--> statement-breakpoint
TRUNCATE TABLE "foo"."bar";
