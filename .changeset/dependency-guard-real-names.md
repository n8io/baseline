---
"app": major
---

The dependency guard now checks an npm alias (`npm:<name>@<range>`) by its real name, and refuses git, GitHub, URL and jsr specs unless the dependency's `dependencies-allowed.json` reason quotes the spec in backticks. Catalog entries and `overrides` are not checked yet (#1359).
