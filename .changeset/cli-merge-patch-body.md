---
"@n8io/baseline-cli": patch
---

A command reads its body flags from any JSON media type of the operation's request body, not only `application/json`, so a PATCH declared as `application/merge-patch+json` keeps its flags.
