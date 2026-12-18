---
"@n8io/baseline-http": major
"@n8io/baseline-live": major
"app": major
---

A problem body's `type` is now the URN `urn:baseline:problem:<kebab-code>` (it was the relative `/problems/<kebab-code>`), and a body carries `instance`, `urn:baseline:trace:<traceId>`, whenever it carries `traceId`. A Project that reads or asserts on the old `type` changes it, and regenerates `clients/sdk/`.
