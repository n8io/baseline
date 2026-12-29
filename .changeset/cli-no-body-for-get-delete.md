---
"@n8io/baseline-cli": major
---

A GET, HEAD, OPTIONS or DELETE operation gets no `--data` and no body flags, even when its document gives it a JSON `requestBody`, so the CLI offers what the MCP offers for the same operation. Its arguments go in the query. A script that sent a body with one of those methods must send the fields as query flags the document declares, or call the API directly.
