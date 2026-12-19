---
"app": minor
---

Add the `mcp` piece: a Model Context Protocol server at `/mcp` beside the API, with its own audience, tools built from the OpenAPI document (reads only until a write is listed), and `pnpm piece-remove mcp` to take it out without touching the API.
