---
"@n8io/baseline-cli": minor
---

`cliCreate` reads an operation's header parameters (such as `If-Match`) as flags, `--if-match`, and sends them as request headers; before, any header parameter in the document made the CLI refuse to start. Only a cookie parameter is refused now.
