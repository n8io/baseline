# @n8io/baseline-analytics

**Analytics events that can never slow or fail a request**: what an Actor did, sent to product analytics after the change commits, for funnels and retention.

```sh
pnpm add @n8io/baseline-analytics
```

![An event after a committed change: track returns at once, the event waits in a buffer of at most 4 in flight and 1000 waiting, then goes to OpenPanel from a server lane with a client ID and secret or a browser lane with a client ID only, fetch keepalive and Allowed domains](https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/analytics-events.svg)

## Guarantees

| You get                         | How                                                                                                                                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fire and forget**             | `track` returns at once and never throws: a failed send is logged at warn and dropped.                                                                                                                                                 |
| **Bounded sockets**             | OpenPanel takes one event per request: at most 4 requests are open and up to 1000 events wait. The rest, or any while a breaker is open because OpenPanel keeps failing, are dropped and counted: one warn per 10 s carries the count. |
| **Bounded shutdown**            | `close()` sends what is buffered, then waits for the sends in flight. Each send times out after 5 s, so `close()` is bounded too. `await using` calls it.                                                                              |
| **Ids and counts only**         | The contract for `properties`: ids and counts, never a Model, an input or personal data.                                                                                                                                               |
| **No location guessed**         | A server send does not forward `x-client-ip`: the server's IP is not the Actor's.                                                                                                                                                      |
| **Refusals are loud**           | A refused or failed send (a non-2xx answer, a timeout) is logged at warn, never dropped silently.                                                                                                                                      |
| **Self-hosting**                | `vendor.apiUrl` points it at your OpenPanel; anything but a plain `https` URL throws, so the client secret cannot go to a URL with credentials or a query. Any other `vendor` key throws too.                                          |
| **Works with no account**       | `analyticsLoggerCreate()` logs each event at debug instead, for development and tests.                                                                                                                                                 |
| **Swap the vendor in one line** | `Analytics` and `AnalyticsEvent` name no vendor: a new `analytics<Vendor>Create` adapter here and one line in the Project; callers do not change.                                                                                      |

## Example

### Server

```ts
import { analyticsOpenpanelCreate } from "@n8io/baseline-analytics/openpanel";

const analytics = analyticsOpenpanelCreate({
	clientId: ENV.OPENPANEL_CLIENT_ID,
	clientSecret: ENV.OPENPANEL_CLIENT_SECRET,
});

analytics.track({
	actorId: actor.id,
	name: "foo.created",
	properties: { fooId: foo.id },
});

await analytics.close(); // at shutdown
```

OpenPanel has its own entry, `@n8io/baseline-analytics/openpanel`; the root names no vendor (`Analytics`, `AnalyticsEvent`, `analyticsLoggerCreate`).

Call `track` after the change commits, and `await analytics.close()` at shutdown.

### Browser

```ts
import { analyticsOpenpanelCreate } from "@n8io/baseline-analytics/openpanel";

const analytics = analyticsOpenpanelCreate({
	clientId: PUBLIC_OPENPANEL_CLIENT_ID, // no secret in a browser
});

button.addEventListener("click", () => {
	analytics.track({ actorId, name: "foo.opened", properties: { fooId } });
});

addEventListener("pagehide", () => void analytics.close());
```

Tests pass `analyticsLoggerCreate()`, the Package's stand-in with no account (a logger fallback, not a memory adapter), or an `Analytics` (`track`, `close` and `Symbol.asyncDispose`) that records what it was handed.

## Reference

<details><summary><b>OpenPanel</b></summary>

**OpenPanel**

`analyticsOpenpanelCreate({ clientId, clientSecret?, vendor? })` sends each event to OpenPanel's `/track` with `fetch`, so it runs in Node and in browsers. The API takes one event per request: at most 4 requests are open, up to 1000 events wait, and the rest are dropped and counted (one warn per 10 s, as above). A breaker skips sends while OpenPanel keeps failing, and `close()` waits for every send, each bounded by the 5 s timeout (a full queue of 1000 waiting events drains 4 at a time, so a dead OpenPanel is cut short by the breaker).

| Mode        | You pass                      | Sends                                                                                                                                                                                                |
| ----------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Server**  | `clientId` and `clientSecret` | `openpanel-client-id` and `openpanel-client-secret`. Never put the secret in a browser.                                                                                                              |
| **Browser** | `clientId` only               | `openpanel-client-id` and `fetch` with `keepalive`, so a send already started survives a page unload (events still waiting for a free request do not; no `sendBeacon`: OpenPanel needs a JSON body). |

- **Allowed domains**: in browser mode OpenPanel accepts a send only when the page's Origin is in the project's _Allowed domains_ (project settings). Any other Origin gets a 401, which is logged and dropped.
- **Self-hosting**: `vendor: { apiUrl: "https://analytics.example.com/api" }` points it at your OpenPanel (`/track` is appended). The default is OpenPanel cloud, `https://api.openpanel.dev`. Anything but an `https` URL without query, fragment or credentials throws.
- **No client IP**: a server send does not forward `x-client-ip`, because the server's IP is not the Actor's.
- `actorId` becomes OpenPanel's `profileId`.

```ts
const analytics = analyticsOpenpanelCreate({
	clientId: ENV.OPENPANEL_CLIENT_ID,
	clientSecret: ENV.OPENPANEL_CLIENT_SECRET, // leave out in a browser
});
```

</details>

<details><summary><b>Exports</b></summary>

| Export                                                                                                                              | Does                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Analytics`                                                                                                                         | `track({ name, actorId, properties? })` and `close()`. `track` never throws: a failed send is logged at warn and dropped. `await using` calls `close()` when its block ends.                                                                                                                                                                           |
| `AnalyticsEvent`                                                                                                                    | `name` (`foo.created`), `actorId` and `properties` (`boolean`, `number` or `string` values), which carry ids and counts only, never a Model, an input or personal data.                                                                                                                                                                                |
| `@n8io/baseline-analytics/openpanel`: `analyticsOpenpanelCreate({ clientId, clientSecret?, vendor? })`, `AnalyticsOpenpanelOptions` | Posts each event to OpenPanel's `/track` with `fetch` (see "OpenPanel" above). `now` is the clock for the drop warn's throttle. An empty `clientId` or `clientSecret` throws a `TypeError`, as does a `vendor` key other than `apiUrl` or a `vendor.apiUrl` that is not a plain `https` URL. `vendor`'s type is not exported: write the object inline. |
| `@n8io/baseline-analytics/openpanel`: `analyticsOpenpanelOrigins({ vendor? })`                                                      | The origins a browser sends to, for a CSP `connect-src`: OpenPanel cloud's, or `vendor.apiUrl`'s. Throws a `TypeError` for an `apiUrl` that is not a plain `https` URL.                                                                                                                                                                                |
| `analyticsLoggerCreate({ logger? })`, `AnalyticsLoggerOptions`                                                                      | Logs each event at debug instead, for development and tests. `logger` is anything with a `debug` method (default the Package logger; `null` means the default), so a test passes a plain writer and reads back what it was given.                                                                                                                      |

</details>

<details><summary><b>In the Template</b></summary>

`analyticsOpen({ env, steps })` in `src/analytics-open.ts` picks the adapter as in the Example and, with a client ID and secret, adds a shutdown step named `analytics`. `OPENPANEL_CLIENT_ID`, `OPENPANEL_CLIENT_SECRET` and `OPENPANEL_API_URL` (a self-hosted OpenPanel) are optional: without the first two, events go to the debug log and are not sent. `pnpm piece-remove analytics` deletes the piece.

**In the browser**: the root loader sends the Actor's id (an opaque id, never an email or a name) and the public settings `analyticsOpenSettingsGet({ env }).client` returns, with the page. `AnalyticsBrowser` (`src/ui/analytics-browser.tsx`) opens the adapter in browser mode through `analyticsBrowserOpen({ settings })`, tracks `app.opened` and calls `close()` on `pagehide`, which sends what is buffered with `fetch` keepalive. It does nothing without `OPENPANEL_CLIENT_ID` or a signed-in Actor. The client secret never leaves the server. Two settings outside the code: the OpenPanel project must list the app's origin under _Allowed domains_ (else OpenPanel answers 401), and the CSP `connect-src` allows OpenPanel's origin, which `analyticsOpenSettingsGet({ env }).origins` returns through `analyticsOpenpanelOrigins({ vendor? })`. A same-origin proxy route, so the browser never talks to OpenPanel, is a possible later option and is not built.

</details>

<details><summary><b>Mutation score</b></summary>

`pnpm test:mutation` runs [Stryker](https://stryker-mutator.io) over `src/analytics*.ts` (all but the default logger) with the Package's tests and fails below a **floor of 90%**. The score today is 94.61% (158 killed or timed out, 9 survived of 167 mutants); the survivors are equivalent mutants in URL-shape checks, refusal-message text and timer cleanup. Raise the floor as tests allow; never lower it to pass. CI runs it for every Package.

</details>

**Needs** an OpenPanel client ID and secret (the Template reads `OPENPANEL_CLIENT_ID` and `OPENPANEL_CLIENT_SECRET`). Runs on OpenPanel.
