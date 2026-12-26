---
"@n8io/baseline-http": minor
---

`httpErrorBodyCreate(error, status, { extensions })` adds a Project's own members to a problem body, such as `{ field: "email" }` (RFC 9457 3.2). A standard member (`type`, `status`, `title`, `code`, `instance`, `traceId`) is never replaced, and the trace id stays.
