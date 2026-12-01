---
"@n8io/baseline-queue": patch
---

The Worker's daily Inbox prune deletes in batches of 10,000 rows, and `queueMigrate` indexes `queue.inbox(created_at)` without locking writes.
