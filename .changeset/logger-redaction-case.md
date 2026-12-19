---
"@n8io/baseline-logger": major
---

Redact credential keys whatever their case (`Authorization`, `Set-Cookie`, `sessionToken`, `webhook_secret`) at any depth up to six, and serialise an Error under any key (`error`, `cause`, ...) to the safe shape, never only under `err`.
