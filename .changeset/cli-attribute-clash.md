---
"@n8io/baseline-cli": major
---

`cliCreate` now throws a `TypeError` when two fields store under one attribute, such as `address1` and `address_1`, which both store under `address1`. Before, one value silently overwrote the other, and the request carried the survivor under both field names. It also throws on a field whose flag Commander cannot read as one: a name with a space, comma or pipe (Commander read `token x` as `--token`, which could pass a value to the global `--token`), or with a dash that leads, doubles or ends the name. A Project whose OpenAPI document has such a pair, or a field with such a name, must rename it, and then regenerate the SDK.
