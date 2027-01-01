-- Passes alone. migration-lint.test.ts gives it with validate.sql, which must then fail.
ALTER TABLE "foo"."bar" ADD CONSTRAINT "bar_text_check" CHECK ("text" <> '') NOT VALID;
