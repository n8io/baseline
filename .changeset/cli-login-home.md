---
"@n8io/baseline-cli": patch
---

`login` finds the home directory from `HOME` first, so it follows the environment of the thread that runs it.
