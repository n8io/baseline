# @n8io/baseline-mcp

**The contract for an MCP server beside an API**: what a tool is, which tools are read-only, and what a client must present. `mcpToolsCreate` turns the API's OpenAPI document into tools, and an auth middleware to guard the endpoint you serve them from.

```sh
pnpm add @n8io/baseline-mcp
```

![A client posts to /mcp and gets a 401 challenge, reads the protected-resource metadata, obtains a token whose audience is the MCP, then calls a tool, which runs the API's Use case as the Actor the token names](https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/mcp-request.svg)

## Guarantees

| You get                    | How                                                                                                                                                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One word per operation** | A tool's name is the operation's `operationId`, which is its Use case name.                                                                                                                                                                                                         |
| **Reads first**            | Every read is a tool; a write is a tool only when its `operationId` is in `writes`.                                                                                                                                                                                                 |
| **Its own auth**           | The MCP has its own audience; an API token is refused there and the reverse.                                                                                                                                                                                                        |
| **No token passthrough**   | The token names the Actor; it is never sent on to another service.                                                                                                                                                                                                                  |
| **Cheap to read**          | Descriptions are one sentence, schemas keep only what builds a call, results drop `null` fields and are cut at `mcpBudget.resultBytes`, and a list tool answers `mcpBudget.listLimit` items unless asked for more. `mcpToolsBudgetCheck` fails a tool or list over its byte budget. |
| **Traced by convention**   | `mcpTelemetryRequestRun` makes one SERVER span per request, `tools/call widgetGet`, with the OpenTelemetry MCP attributes and `error.type` on a failure, and continues the trace in `params._meta`.                                                                                 |
| **Removable on its own**   | Nothing in the API imports it. The decision: [ADR 0016](../../docs/adr/0016-mcp-is-a-removable-sibling-piece.md).                                                                                                                                                                   |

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

| Export                                         | Does                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcpToolsCreate`                               | Builds the sorted tools from an OpenAPI document; throws `TypeError` on a bad document or a `writes` typo.                                                                                                                                                                                                                                   |
| `McpToolsOptions`                              | `document` and optional `policy`.                                                                                                                                                                                                                                                                                                            |
| `McpTool`                                      | A tool: `name`, `description`, `inputSchema`, `annotations`, `access`, `operation` (`method`, `path`).                                                                                                                                                                                                                                       |
| `McpToolAnnotations`                           | The MCP spec's tool annotations: `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint` (always `false`) and `title`.                                                                                                                                                                                                          |
| `mcpTelemetryRequestRun`                       | Runs the answer to one request in a SERVER span named `{mcp.method.name} {tool}` (the tool only for `tools/call`); `errorType` reads the answer for `error.type`, `tool_error` for a failed tool and the code for a JSON-RPC error.                                                                                                          |
| `mcpBudget`                                    | The byte limits: `toolBytes`, `resultBytes`, `descriptionChars` and the default list page, `listLimit`.                                                                                                                                                                                                                                      |
| `mcpToolsBudgetCheck`                          | Takes the listed tools and returns one line for each tool over `mcpBudget.toolBytes`, or over its own number in an optional `{ toolBytes }` by name, and for the whole list over an optional `{ toolsBytes }`; none when it fits.                                                                                                            |
| `mcpResultCompact`                             | Writes a result's JSON without `null` fields and cuts it at `resultBytes` with a marker that says how to read the rest.                                                                                                                                                                                                                      |
| `McpToolListed`, `mcpToolListed`               | A tool as `tools/list` shows it, without `access` and `operation`.                                                                                                                                                                                                                                                                           |
| `mcpTelemetryApiRun`                           | Runs an in-process API call in a child span, so the route a router names the span after never renames the MCP request's span.                                                                                                                                                                                                                |
| `mcpTelemetryAttributes`, `mcpTelemetryValues` | The span attribute keys and values, in one file so a convention rename is one line.                                                                                                                                                                                                                                                          |
| `McpToolAccess`                                | `"read"` or `"write"`.                                                                                                                                                                                                                                                                                                                       |
| `McpToolInputSchema`                           | The JSON Schema of a tool's input, copied from the OpenAPI document's request body or parameters.                                                                                                                                                                                                                                            |
| `McpToolPolicy`                                | `writes`: the `operationId`s opted in as write tools; empty by default.                                                                                                                                                                                                                                                                      |
| `McpAuthRules`                                 | The MCP's `audience`, `resource`, optional `resourceName`, `authorizationServers` and `scopes`. Plain http is refused off loopback: `resource` and each issuer are https, or http only on localhost, a .localhost name, 127.0.0.0/8 or ::1.                                                                                                  |
| `McpProtectedResourceMetadata`                 | The body of `/.well-known/oauth-protected-resource/mcp` (RFC 9728).                                                                                                                                                                                                                                                                          |
| `mcpAuthMiddlewareCreate`                      | Hono middleware: 401 with the `WWW-Authenticate` challenge, 403 `insufficient_scope`, 403 `access_denied` for a person the app's `actorLookup` turned away, else sets `c.var.mcpActor`. Takes the MCP's own `Authn`. Refuses `rules` with plain http off loopback (https, or http only on localhost, a .localhost name, 127.0.0.0/8 or ::1). |
| `McpAuthMiddlewareOptions`                     | What the middleware takes: `authn`, `rules`, optional `scopes`.                                                                                                                                                                                                                                                                              |
| `mcpAuthMetadataCreate`                        | The metadata body for `rules`. Refuses plain http off loopback (https, or http only on localhost, a .localhost name, 127.0.0.0/8 or ::1).                                                                                                                                                                                                    |
| `mcpAuthMetadataPath`                          | The well-known path to serve it at. Refuses plain http off loopback (https, or http only on localhost, a .localhost name, 127.0.0.0/8 or ::1).                                                                                                                                                                                               |

</details>

**Needs** `hono` as a peer, and an `Authn` of its own from `@n8io/baseline-authn` whose `audience` is the MCP's. No env.
