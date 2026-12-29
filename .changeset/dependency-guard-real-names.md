---
"app": major
---

The dependency guard now checks an npm alias (`npm:<name>@<range>`) by its real name, and refuses git, GitHub, URL and jsr specs unless the dependency's `dependencies-allowed.json` reason quotes the spec in backticks. It also checks the catalog entries and `overrides` of `pnpm-workspace.yaml`, read with a YAML parser, and fails a file it cannot parse (#1359). The guard first shipped in app@30.8.2. A Project that upgrades from an older release to this one has no base copy of the guard, so its upgrade pull request runs the guard's own copy, which imports `yaml` without an install, and that check fails until the guard is on the base branch.
