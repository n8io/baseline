---
"app": minor
---

`POST /api/v1/foos` and `POST /api/v1/foos/{fooId}/bars` answer 201 with a `Location` header (RFC 9110 10.2.2) naming the new resource, and the OpenAPI document declares it.
