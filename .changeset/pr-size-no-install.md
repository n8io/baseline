---
"app": patch
---

The `pr-size` Template-upgrade exemption reads `.template.json`'s release without a package: the job runs the script before any `pnpm install`, and the first version imported `semver`, so it died with `ERR_MODULE_NOT_FOUND` on the upgrade it was written for. A test now fails a `pr-size-*` script that imports anything but `node:` modules.
