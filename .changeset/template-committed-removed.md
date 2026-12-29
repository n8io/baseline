---
"app": major
---

`EventsPublisher` in `@n8io/baseline-queue` no longer has `committed()`. A Template upgrade does not change a Project's own contexts: in each `<context>-transaction.postgres.ts`, delete the `committed` list, `eventsCreate` and the loop that runs the list after `postgresTransactionRun`, and pass `transactionPortsGuard(events.publisherCreate<<Model>EventMap>(pgClient), isOpen)` as each Events port, as `app@<version>:apps/app/src/contexts/foo/adapters/outbound/foo-transaction.postgres.ts` does.
