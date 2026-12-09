---
"@n8io/baseline-analytics": patch
"@n8io/baseline-authn": patch
"@n8io/baseline-authn-client": patch
"@n8io/baseline-authn-server": patch
"@n8io/baseline-cli": patch
"@n8io/baseline-sdk": patch
---

Build every URL with the native URL API instead of joining strings, so the sign-in redirects, the OpenPanel track URL, the memory token call and the CLI login messages come out as before. Two visible changes: a query built for a sign-in redirect encodes a space as `+` (it was `%20`; both decode the same), and `sdkFetch`'s refusal reads `refusing to send a token to http://host, which is not https` (was `...host: it is not https`). `@n8io/baseline-authn-server` and `@n8io/baseline-authn-client` now depend on `@n8io/baseline-shared`.
