---
"@n8io/baseline-cli": patch
---

`cliCreate` now throws on a field whose flag starts with `no-` (such as `noCache`), which was silently never sent, and matches a tag as text, not as a pattern. An empty number flag (`--limit ""`) exits 1 and no longer sends `0`.
