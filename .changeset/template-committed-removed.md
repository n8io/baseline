---
"app": major
---

`EventsPublisher` in `@n8io/baseline-queue` no longer has `committed()`. A Template upgrade does not change a Project's own contexts: in each `<context>-transaction.postgres.ts`, delete the `committed` list, the `committed.push(publisher.committed)` line and the loop that runs the list after `postgresTransactionRun`, so `eventsCreate` returns `transactionPortsGuard(events.publisherCreate<M>(pgClient), isOpen)` and the port returns the result of `postgresTransactionRun`.
