---
"app": patch
---

`pnpm api-check` reads a base document from before the cursor cap with its list `cursor` capped at 2048 characters, so a Project upgrading to the release that added `cursorSchema` no longer fails oasdiff on `request-property-max-length-set`. Only the server writes a cursor, and none was longer. To upgrade a Project: nothing to do.
