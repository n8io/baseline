---
"@n8io/baseline-mcp": major
---

**Breaking:** MCP auth rules now refuse an `http:` resource or issuer URL unless its host is loopback (`localhost`, a `.localhost` name, `127.0.0.0/8` or `::1`). Before this, plain http was accepted for any host. A Project whose `APP_URL` is http on a non-loopback host now fails to boot. Change `APP_URL`, and any http issuer URL, to https, or use a loopback host for local http.
