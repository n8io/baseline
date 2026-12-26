---
"@n8io/baseline-authn": patch
"@n8io/baseline-authn-server": patch
---

A sign-in after a sign-out works again on a provider that refuses `prompt=select_account`, such as Clerk: the callback asks for `prompt=login` instead, and for no prompt when that is refused too. An app that set `authorizeParams: { prompt: "" }` to get around it can drop that (#1310).
