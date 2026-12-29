# @n8io/baseline-cli

## 2.0.0

### Major Changes

- ec53348: `cliCreate` now throws a `TypeError` when two fields store under one attribute, such as `address1` and `address_1`, which both store under `address1`. Before, one value silently overwrote the other, and the request carried the survivor under both field names. It also throws on a field whose flag Commander cannot read as one: a name with a space, comma or pipe (Commander read `token x` as `--token`, which could pass a value to the global `--token`), or with a dash that leads, doubles or ends the name. A Project whose OpenAPI document has such a pair, or a field with such a name, must rename it, and then regenerate the SDK.
- 11f2336: `cliCreate` now throws a `TypeError` at once on a field whose flag starts with `no-` (such as `noCache`). Such a field was silently never sent, because the CLI reads `--no-cache` as the negation of `cache`. A Project whose OpenAPI document has one must rename the field, for example to `cacheDisabled`, and then regenerate the SDK. Tags are now matched as text, not as a pattern, and an empty number flag (`--limit ""`) exits 1 instead of sending `0`.
- 48d3dd8: The CLI's global options `--env`, `--url` and `--token` must come before the command: `acme --env production foo get --id 1`, and `acme --env production login --client-id ci`. Commander used to read them anywhere on the line, so a `--url=` after a field's flag set the base URL, and the bearer token went with it, to another host. After the command they are now unknown options and exit 1. Move any script that puts them after the command.
- f76b921: A GET, HEAD, OPTIONS or DELETE operation gets no `--data` and no body flags, even when its document gives it a JSON `requestBody`, so the CLI offers what the MCP offers for the same operation. Its arguments go in the query. A script that sent a body with one of those methods must send the fields as query flags the document declares, or call the API directly.
- 4361267: The CLI, the MCP and the Template now read an OpenAPI document with one reader, `sharedOpenapiOperationsRead`, `sharedOpenapiInputRead` and `sharedOpenapiRefFollow` in `@n8io/baseline-shared`, so they agree on an operation's parameters and body media. An operation's parameter replaces the path item's one with the same `in` and name, and the body's type is its JSON one, else its first.

  `McpTool.operation` now also carries `bodyMedia`, `bodyWhole` and `query`, so a tool call no longer reads the document again. Code that builds an `McpTool` adds the three fields. The Template drops `src/mcp-open-operation.ts`, and `mcpOpenCallRun` no longer takes `document`.

  The CLI now throws on a `$ref` that points outside the document, at nothing or in a cycle, where it used to read an empty schema, and no longer stops after 20 hops.

### Patch Changes

- 32db5c2: The login URL rule now also accepts `http://` to a `.localhost` name, because `cliLoginRun` uses the shared loopback check.
- bbc5749: Read `login`'s client secret from stdin in a file of its own. Nothing changes for a CLI's users.
- Updated dependencies [8aa967e]
- Updated dependencies [32db5c2]
- Updated dependencies [f76b921]
- Updated dependencies [4361267]
  - @n8io/baseline-shared@1.3.0

## 1.6.1

### Patch Changes

- 8b67c38: Log a failure that was swallowed (queue settle, worker stop and blocked-key check, live late subscribe, postgres pool end, LaunchDarkly provider close) through the Package's logger; every remaining ignored failure goes through `sharedPromiseIgnoreFailure`, which says why it is safe.
- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0

## 1.6.0

### Minor Changes

- 2dfaa87: `cliCreate` reads an operation's header parameters (such as `If-Match`) as flags, `--if-match`, and sends them as request headers; before, any header parameter in the document made the CLI refuse to start. Only a cookie parameter is refused now.

### Patch Changes

- abaa3d2: `login` finds the home directory from `HOME` first, so it follows the environment of the thread that runs it.
- 67bc19e: Internal refactor with no behavior change: the login, fetch, breaker and shutdown code is split into small functions, and type casts are replaced with type guards.
- Updated dependencies [67bc19e]
- Updated dependencies [13810cc]
- Updated dependencies [ef61a96]
- Updated dependencies [bb5adfa]
  - @n8io/baseline-sdk@2.2.2
  - @n8io/baseline-shared@1.1.2

## 1.5.1

### Patch Changes

- c0828bb: Build every URL with the native URL API instead of joining strings, so the sign-in redirects, the OpenPanel track URL, the memory token call and the CLI login messages come out as before. Two visible changes: a query built for a sign-in redirect encodes a space as `+` (it was `%20`; both decode the same), and `sdkFetch`'s refusal reads `refusing to send a token to http://host, which is not https` (was `...host: it is not https`). `@n8io/baseline-authn-server` and `@n8io/baseline-authn-client` now depend on `@n8io/baseline-shared`.
- Updated dependencies [c0828bb]
- Updated dependencies [c0828bb]
  - @n8io/baseline-sdk@2.2.1
  - @n8io/baseline-shared@1.1.1

## 1.5.0

### Minor Changes

- c91b401: `sdkFetch` refuses to send a token over http except to loopback and does not follow redirects on a call with a token; the CLI warns when `--token` is used and points to `<NAME>_TOKEN` or `login`.

### Patch Changes

- Updated dependencies [c91b401]
- Updated dependencies [c91b401]
  - @n8io/baseline-sdk@2.2.0
  - @n8io/baseline-shared@1.1.0

## 1.4.1

### Patch Changes

- 9553042: A command reads its body flags from any JSON media type of the operation's request body, not only `application/json`, so a PATCH declared as `application/merge-patch+json` keeps its flags.

## 1.4.0

### Minor Changes

- 3bdbda0: `cliCreate` reads an OpenAPI 3.2 document's QUERY operations as commands, so `foo list --limit 2` sends its flags as the QUERY's JSON body. A command whose operation has a body now sends `{}` when it gets no body flag and no `--data`, where it sent no body before: a QUERY then lists with its defaults.

### Patch Changes

- Updated dependencies [3bdbda0]
  - @n8io/baseline-sdk@2.1.0

## 1.3.1

### Patch Changes

- a90e83d: `login` no longer follows a redirect from the token endpoint. A 3xx now fails the login with an error naming the redirect, so the client secret is never re-sent to another URL.
- @n8io/baseline-sdk@2.0.3

## 1.3.0

### Minor Changes

- 3e45f69: Exported types and functions take and return readonly arrays (fields, choices, commands, scopes), so a caller's array is never edited and an array a Package returns cannot be. A mutable array a caller passes in still compiles; code that edits a returned array, or hands it to a function that wants `T[]`, copies it first.

### Patch Changes

- f0993b4: Read index-signature properties with bracket access, which the stricter noPropertyAccessFromIndexSignature compiler flag requires. No behavior change.
- Updated dependencies [d5953b6]
  - @n8io/baseline-sdk@2.0.1

## 1.2.0

### Minor Changes

- f216435: `CliOptions`, the type `cliCreate` takes, is exported. A document or `operations` that `cliCreate` cannot turn into commands now throws a `TypeError` (still an `Error`) whose message starts with `cliCreate: document` or `cliCreate: operations`.

### Patch Changes

- e7bc75a: Internal names and tests tidied; adds the `test:unit` script so root `pnpm test:unit` runs this Package's tests.
- 84c85e1: README and doc comment wording: examples show their imports, Exports rows name each export, and glossary words read as the glossary writes them.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).
- Updated dependencies [84c85e1]
- Updated dependencies [e7bc75a]
- Updated dependencies [9a5b1a1]
- Updated dependencies [f216435]
  - @n8io/baseline-sdk@2.0.0

## 1.1.0

### Minor Changes

- 0fe738d: The CLI picks an environment by name: `--env <name>`, else `<NAME>_ENV`, chooses a base URL from the OpenAPI document's `servers` (a server's `description` is the name). `--url` and `<NAME>_URL` stay as an override for tests, worktree instances and one-off servers; a flag beats an env var, and a URL overrides an environment. With neither an environment nor a URL, a command exits 1 and lists the names; `--help` lists them too. `login --env <name>` logs in to that environment, and the stored login now keeps one token per URL, so each environment keeps its own. `--env` joins the flags the CLI keeps for itself, so `cliCreate` throws on a field named `env`. `CliDocument` gains `servers`.

  To upgrade: log in again once (a login stored by 1.x is dropped). Set `<NAME>_ENV` (or pass `--env`) where you set `<NAME>_URL` today, once the SDK's `openapi.json` lists your environments; `<NAME>_URL` keeps working.
- d368a53: Flag help shows each field's description, allowed values (`enum`) and default, and a value outside the `enum` exits 1 before any request.
- 91c4516: `login` sends its token request through `@n8io/baseline-sdk`, so it gets the SDK's timeouts (10 s for the response, 30 s for the whole call) instead of waiting forever, and is sent once, never retried. When no answer comes it exits 1 with `login failed: POST <url>/auth/token got no answer: <reason>`.

### Patch Changes

- 315db5e: The README opens with a diagram of how a command reaches its SDK function, and its example matches the Template's `clients/cli/cli.ts`.
- Updated dependencies [03d501e]
  - @n8io/baseline-sdk@1.0.0

## 1.0.0

### Major Changes

- 5ddc04e: Add `@n8io/baseline-cli`: `cliCreate({ document, name, operations })` turns a Project's OpenAPI document and its generated SDK functions into a command line client. Each operation is `<tag> <rest of operationId>` in kebab-case (`fooCreate` under the tag `foo` is `foo create`), its path, query and body fields are kebab-case flags, and `--data` sends a body from JSON or `@file.json`. A response prints its JSON to stdout; a Problem prints its title and code to stderr and exits 1. The base URL is `--url` or `<NAME>_URL`; the token is `--token`, then `<NAME>_TOKEN`, then the one `<name> login --client-id <id>` stored (client credentials against `/auth/token`, the secret from `<NAME>_CLIENT_SECRET` or stdin, kept in the OS config directory with mode 600 and sent only to the URL it came from).
