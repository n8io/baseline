---
"@n8io/baseline-mcp": patch
---

MCP auth rules now refuse an `http:` resource or issuer URL unless its host is loopback (`localhost`, a `.localhost` name, `127.0.0.0/8` or `::1`). Before this, plain http was accepted for any host. Serve any other host over https.
