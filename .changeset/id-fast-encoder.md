---
"@n8io/baseline-id": patch
---

`idCreate` and `idFromUuid` encode the id suffix with integer math instead of BigInt, about 9 times faster. The output is unchanged.
