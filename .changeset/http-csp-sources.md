---
"@n8io/baseline-http": minor
---

`httpSecureHeadersCreate` takes `imgSrc`, `styleSrc` and `workerSrc`. Each adds that CSP directive with `'self'` and the sources given, so a page that shows an identity provider's avatars or starts a service worker no longer has to rewrite the header; without them the policy is the same as before.
