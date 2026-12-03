---
"@n8io/baseline-sdk": minor
"@n8io/baseline-cli": minor
"@n8io/baseline-shared": minor
---

`sdkFetch` refuses to send a token over http except to loopback and does not follow redirects on a call with a token; the CLI warns when `--token` is used and points to `<NAME>_TOKEN` or `login`.
