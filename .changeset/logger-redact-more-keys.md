---
"@n8io/baseline-logger": patch
---

Fields named `jwt`, or ending in `accessKey`, `privateKey`, `signingKey`, `sessionKey`, `sessionId`, `signature`, `credential` or `credentials`, now log as `[Redacted]`.
