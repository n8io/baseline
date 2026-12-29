---
"@n8io/baseline-cli": major
---

`cliCreate` now throws a `TypeError` when two fields store under one attribute, such as `address1` and `address_1`, which both store under `address1`. Before, one value silently overwrote the other, and the request carried the survivor under both field names. A Project whose OpenAPI document has such a pair must rename one field, and then regenerate the SDK.
