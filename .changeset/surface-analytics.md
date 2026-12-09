---
"@n8io/baseline-analytics": major
---

`analyticsOpenpanelOrigin(apiUrl?)` becomes `analyticsOpenpanelOrigins({ vendor? })` and returns `readonly string[]`, the same shape as the feature-flags origins helpers: pass the `vendor` you give `analyticsOpenpanelCreate`.
