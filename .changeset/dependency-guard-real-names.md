---
"app": major
---

The dependency guard now checks an npm alias (`npm:<name>@<range>`) by its real name, and refuses git, GitHub, URL and jsr specs unless the dependency's `dependencies-allowed.json` reason quotes the spec in backticks. It also checks the catalog entries and `overrides` of `pnpm-workspace.yaml`, read with a YAML parser, and fails a file it cannot parse (#1359).
