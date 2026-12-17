---
"app": minor
---

`GET /api/v1/foos/{fooId}` and `PATCH` answer a strong `ETag` (RFC 9110 8.8.3). `PATCH` and `DELETE` take an optional `If-Match` and answer 412 `FooPreconditionFailed` when no ETag matches the foo as it stands, checked on the locked row inside the write's transaction. The OpenAPI document and the SDK declare the header and the 412.
