---
"@n8io/baseline-http": minor
"app": patch
---

`httpSecureHeadersCreate` takes `permissionsPolicy`, so an app can let its own pages use the camera, microphone, location, payment or USB: `{ camera: ["self"] }`. All five stay denied without it (#1216).
