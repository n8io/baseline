---
"app": minor
---

The foo Use cases publish `foo.updated` (a rename or an archive) and `foo.deleted` in their transaction, and the cache clear and the live update now run as Event handlers on the Worker, so a process that dies after the commit no longer loses them. The cache and live updates therefore need the queue and the Worker: `pnpm piece-remove queue` is refused until both are removed. New Use cases `fooCacheInvalidate` and `fooLiveSend`; the stale archive batch is 100 foos, since each publishes an Event.
