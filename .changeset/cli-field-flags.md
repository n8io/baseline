---
"@n8io/baseline-cli": major
---

`cliCreate` now throws a `TypeError` at once on a field whose flag starts with `no-` (such as `noCache`). Such a field was silently never sent, because the CLI reads `--no-cache` as the negation of `cache`. A Project whose OpenAPI document has one must rename the field, for example to `cacheDisabled`, and then regenerate the SDK. Tags are now matched as text, not as a pattern, and an empty number flag (`--limit ""`) exits 1 instead of sending `0`.
