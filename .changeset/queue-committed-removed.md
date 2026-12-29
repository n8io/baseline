---
"@n8io/baseline-queue": major
---

`EventsPublisher` no longer has `committed()`, which did nothing on the queue and on its memory twin: a publish writes on the transaction's client, so there is nothing to send after COMMIT. Delete every call to it.
