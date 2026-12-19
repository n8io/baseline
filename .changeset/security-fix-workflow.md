---
"app": minor
---

`.github/workflows/security-fix.yml` fixes known advisories in the lockfile each day with `pnpm audit --fix` and opens a pull request that merges itself once CI passes; an advisory with no patched release opens a `security` issue. It runs once the Project sets the variable `UPGRADE_APP_CLIENT_ID` and the secret `UPGRADE_APP_PRIVATE_KEY` (an App with Contents and Pull requests write). The Dockerfile's `node:26-alpine` base image moves to its current digest.
