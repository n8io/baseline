---
"app": major
---

The dependency guard now checks the real package name of an npm alias (`npm:<name>@<range>`) and refuses git, GitHub, URL and jsr specs in `dependencies`, `devDependencies` and `optionalDependencies` outright, with no allow path. Catalog entries and `overrides` in `pnpm-workspace.yaml` and `package.json` are not checked yet (follow-up #1359). A Project with a refused spec must switch to a registry version.
