---
"@n8io/baseline-queue": patch
"app": patch
---

`queueCreate` before `queueMigrate` has run, or after an upgrade it has not run for, now logs an error saying to run `queueMigrate` (`pnpm migrate`) before the Server and Worker start, and rejects with `code` "QUEUE_MIGRATE_NEEDED". The logger keeps `code` but never a message, so a first deploy that skipped migrate showed only a bare "a connection did not open".
