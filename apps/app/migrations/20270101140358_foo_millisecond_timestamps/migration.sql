-- migration-lint-allow: column-type foo and bar are the Template example context, small enough to rewrite
DROP INDEX "foo"."foo_created_by_idx";--> statement-breakpoint
ALTER TABLE "foo"."foo" ALTER COLUMN "created_at" SET DATA TYPE timestamp(3) with time zone USING "created_at"::timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "foo"."foo" ALTER COLUMN "updated_at" SET DATA TYPE timestamp(3) with time zone USING "updated_at"::timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "foo"."foo" ALTER COLUMN "archived_at" SET DATA TYPE timestamp(3) with time zone USING "archived_at"::timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "foo"."bar" ALTER COLUMN "created_at" SET DATA TYPE timestamp(3) with time zone USING "created_at"::timestamp(3) with time zone;