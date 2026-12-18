---
"@n8io/baseline-shared": minor
"@n8io/baseline-telemetry": patch
---

Add `sharedUrlQueryRedact`, a tested query-string redactor with a list of sensitive parameters (token, code, key, secret, signature and the like), and make telemetry's cleanup use it.
