---
"app": patch
---

A Dockerfile may give its build a secret with `RUN --mount=type=secret,id=<name>`, such as a token to upload source maps or install a private package; the value never lands in an image layer. `dockerfile.test.ts` still refuses a registry `_authToken`, a secret mount without an id, and a secret passed as an `ARG` or `ENV`.
