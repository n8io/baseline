---
"app": major
---

The dependency guard now checks the real package name of an npm alias (`npm:<name>@<range>`) and rejects direct git, GitHub and URL dependency specs unless listed in the allow file. A Project with such a spec must list it in that file or change it to a registry version.
