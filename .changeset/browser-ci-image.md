---
"app": patch
---

The `browser` job in `app-ci.yml` runs in the pinned Playwright container image instead of installing system libraries from the Ubuntu apt mirrors on every run.
