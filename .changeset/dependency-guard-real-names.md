---
"app": major
---

The dependency guard now checks the real package name of an npm alias (`npm:<name>@<range>`) and refuses git, GitHub, URL and jsr dependency specs outright, with no allow path. A Project with such a spec must switch to a registry version.
