---
"app": patch
---

Flipt no longer asks GitHub for a newer release at startup (`apps/app/deploy/flipt/default.yml`), so a slow or silent GitHub cannot leave the container unhealthy.
