---
"app": patch
---

Pass the server's logger to `authnCreate` so a JWKS outage that falls back to the last good keys is logged.
