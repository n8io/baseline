---
"app": patch
---

`model-create` and `context-create` format what they write before linting it: Biome could refuse correct code it was still formatting (`useAwaitThenable`), which stopped the command.
