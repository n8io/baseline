---
"@n8io/baseline-mcp": major
---

A GET, HEAD, OPTIONS or DELETE tool gets no request-body input, even when its operation has a JSON `requestBody`. Its arguments are the query fields. The tool's input schema loses those body fields, so a client that sent a body with one of those tools must move the fields to the query.
