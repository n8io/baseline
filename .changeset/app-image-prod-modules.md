---
"app": patch
---

The image builds its production `node_modules` from the tree `pnpm fetch` already installed (`pnpm ls --prod` names what stays), not from a second install out of the store, so the build reads the store index once and no longer fails intermittently with `ERR_PNPM_NO_OFFLINE_TARBALL`. The fetch step drops its debug lines.
