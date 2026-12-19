# @n8io/baseline-mcp

**The contract for an MCP server beside an API**: what a tool is, which tools are read-only, and what a client must present. `mcpToolsCreate` turns the API's OpenAPI document into tools; the server comes later.

```sh
pnpm add @n8io/baseline-mcp
```

## Guarantees

| You get                    | How                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **One word per operation** | A tool's name is the operation's `operationId`, which is its Use case name.                                       |
| **Reads first**            | Every read is a tool; a write is a tool only when its `operationId` is in `writes`.                               |
| **Its own auth**           | The MCP has its own audience; an API token is refused there and the reverse.                                      |
| **No token passthrough**   | The token names the Actor; it is never sent on to another service.                                                |
| **Removable on its own**   | Nothing in the API imports it. The decision: [ADR 0016](../../docs/adr/0016-mcp-is-a-removable-sibling-piece.md). |

## Example

```ts
import { mcpToolsCreate } from "@n8io/baseline-mcp";

const document = await (
  await fetch("https://api.example.com/api/v1/openapi.json")
).json();

// Every read is a tool; fooCreate is exposed because it is listed.
const tools = mcpToolsCreate({ document, policy: { writes: ["fooCreate"] } });
// [{ name: "fooGet", access: "read", operation: { method: "GET", path: "/api/v1/foos/{fooId}" }, ... }]
```

## Reference

<details><summary><b>Exports</b></summary>

| Export                         | Does                                                                                                       |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `mcpToolsCreate`               | Builds the sorted tools from an OpenAPI document; throws `TypeError` on a bad document or a `writes` typo. |
| `McpToolsOptions`              | `document` and optional `policy`.                                                                          |
| `McpTool`                      | A tool: `name`, `description`, `inputSchema`, `access`, `operation` (`method`, `path`).                    |
| `McpToolAccess`                | `"read"` or `"write"`.                                                                                     |
| `McpToolInputSchema`           | The JSON Schema of a tool's input, copied from the OpenAPI document's request body or parameters.          |
| `McpToolPolicy`                | `writes`: the `operationId`s opted in as write tools; empty by default.                                    |
| `McpAuthRules`                 | The MCP's `audience`, `resource`, `authorizationServers` and `scopes`.                                     |
| `McpProtectedResourceMetadata` | The body of `/.well-known/oauth-protected-resource/mcp` (RFC 9728).                                        |

</details>

**Needs** nothing: no peers and no env. Nothing consumes the tools yet; the server and the Template wiring are later tickets in epic #1098.
