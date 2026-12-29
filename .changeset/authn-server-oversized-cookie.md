---
"@n8io/baseline-authn-server": patch
---

A token that makes a sign-in cookie larger than the 4,096 bytes a browser keeps now shows the sign-in failed page (401 or sign-in on refresh) and logs one warn, instead of redirecting back to sign-in forever.
