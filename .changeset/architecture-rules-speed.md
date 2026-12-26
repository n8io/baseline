---
"app": patch
---

Architecture rules A14, A23 and A29 find each context's Models once instead of once per file, so the unit tests stay inside their 5 s limit on a Project with thousands of files (#1298).
