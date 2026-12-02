---
"app": patch
---

Give every test that boots the production server the suite's boot budget instead of vitest's 5 s default, and make the e2e afterAll hooks stop the browser and the Server together and log each stage's duration when teardown is slow (#815).
