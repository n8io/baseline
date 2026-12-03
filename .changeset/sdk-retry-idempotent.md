---
"@n8io/baseline-sdk": minor
---

`sdkFetch` retries every idempotent method: PUT and QUERY are now sent again like GET, HEAD and DELETE (RFC 9110 section 9.2.2, RFC 10008). POST and PATCH are still sent once.
