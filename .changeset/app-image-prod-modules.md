---
"app": patch
---

The image's production install uses `--prefer-offline` instead of `--offline`. It is the only build step that reads pnpm's store index, and when that index misses an entry `pnpm fetch` just wrote, the build used to fail with `ERR_PNPM_NO_OFFLINE_TARBALL`; now the missing package downloads. The fetch step drops its debug lines, which saves about 27 s per build.
