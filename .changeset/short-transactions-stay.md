---
"app": major
---

Architecture rule A37 now also fails, inside a transaction callback, a nested transaction, a `fetch`, and a `Promise.all` or `allSettled` over the transaction's ports. Move the call after the transaction returns, and run the transaction's calls one at a time.
