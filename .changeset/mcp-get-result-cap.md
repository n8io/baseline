---
"app": patch
---

A MCP tool with no `limit`, such as a generated get, now says in its cut marker that the rest cannot be read through it and where to raise its cap, instead of telling a model to pass a limit or cursor it lacks. A Project that needs a large record whole lists the tool and its byte cap in `mcpResultBytes` in `src/server.ts` (`resultBytes` on `mcpOpenRoutesCreate`). A Project gets this with `pnpm template-upgrade`.
