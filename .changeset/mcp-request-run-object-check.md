---
"@n8io/baseline-mcp": patch
---

The request span reads `params._meta` with the same object check the schema code uses, so there is one copy of it; behavior is unchanged.
