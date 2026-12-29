---
"@n8io/baseline-cli": patch
---

The login URL rule now also accepts `http://` to a `.localhost` name, because `cliLoginRun` uses the shared loopback check.
