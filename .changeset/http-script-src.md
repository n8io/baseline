---
"@n8io/baseline-http": minor
---

`httpSecureHeadersCreate` takes `scriptSrc`, sources added to the CSP's `script-src` after `'self'` and the nonce, such as `'wasm-unsafe-eval'` for a page that compiles WebAssembly. Without it the policy is unchanged.
