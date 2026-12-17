---
"app": patch
---

`scripts/node-version-require.ts` checks `engines.node` with `semver` (a devDependency) instead of splitting the major by hand.
