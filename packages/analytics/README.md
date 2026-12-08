# @n8io/baseline-analytics

**Analytics events that can never slow or fail a request**: what an Actor did, sent to product analytics after the change commits, for funnels and retention.

```sh
pnpm add @n8io/baseline-analytics
```

## Guarantees

| You get                         | How                                                                                                                                                                                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fire and forget**             | `track` returns at once and never throws: a failed send is logged at warn and dropped.                                                                                                                                                             |
| **Bounded sockets**             | Mixpanel events go out in batches of up to 50, every second or when full, with at most 4 requests open. A batch that finds none free, or a breaker open while Mixpanel keeps failing, is dropped and counted: one warn per 10 s carries the count. |
| **Bounded shutdown**            | `close()` sends what is buffered, then waits for the sends in flight. Each send times out after 5 s, so `close()` is bounded too. `await using` calls it.                                                                                          |
| **Ids and counts only**         | The contract for `properties`: ids and counts, never a Model, an input or personal data.                                                                                                                                                           |
| **No location guessed**         | Geolocation is off: the server's IP is not the Actor's.                                                                                                                                                                                            |
| **Malformed events are loud**   | Ingestion runs in strict mode, so a malformed event is refused and logged instead of dropped silently.                                                                                                                                             |
| **Data residency**              | `vendor.host` picks the ingestion host; anything but a bare host name throws, so the token cannot go to a URL with a path or scheme of its own. Any other `vendor` key throws too.                                                                 |
| **Works with no account**       | `analyticsLoggerCreate()` logs each event at debug instead, for development and tests.                                                                                                                                                             |
| **Swap the vendor in one line** | `Analytics` and `AnalyticsEvent` name no vendor: a new `analytics<Vendor>Create` adapter here and one line in the Project; callers do not change.                                                                                                  |

## Example

```ts
import {
	analyticsLoggerCreate,
	analyticsMixpanelCreate,
} from "@n8io/baseline-analytics";

const analytics = ENV.MIXPANEL_TOKEN
	? analyticsMixpanelCreate({ token: ENV.MIXPANEL_TOKEN })
	: analyticsLoggerCreate();

analytics.track({
	actorId: actor.id,
	name: "foo.created",
	properties: { fooId: foo.id },
});
```

Call `track` after the change commits, and `await analytics.close()` at shutdown.

Tests pass `analyticsLoggerCreate()`, the Package's stand-in with no account (a logger fallback, not a memory adapter), or an `Analytics` (`track`, `close` and `Symbol.asyncDispose`) that records what it was handed.

### OpenPanel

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

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                        | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Analytics`                                                                                   | `track({ name, actorId, properties? })` and `close()`. `track` never throws: a failed send is logged at warn and dropped. `await using` calls `close()` when its block ends.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `AnalyticsEvent`                                                                              | `name` (`foo.created`), `actorId` and `properties` (`boolean`, `number` or `string` values), which carry ids and counts only, never a Model, an input or personal data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `analyticsMixpanelCreate({ token, vendor? })`, `AnalyticsMixpanelOptions`                     | Posts events to Mixpanel's ingestion API (`/track`) with `fetch`, in batches of up to 50 flushed every second (`flushIntervalMs`, default 1000) or when full, with at most 4 requests open, a breaker while Mixpanel fails, geolocation off and a 5 s timeout per request, so `close()` is bounded too. `now` is the clock for the drop warn's throttle; a test passes its own. `vendor.host` picks the ingestion host for data residency (`api-eu.mixpanel.com`, `api-in.mixpanel.com`), outside the contract; its type is not exported, so write the object inline in the Project's wiring file. An empty `token` throws a `TypeError`, as does a `vendor` key other than `host` or a `vendor.host` that is not a bare host name. It does not use the `mixpanel` Node SDK: 0.24 throws on `init` whenever `HTTPS_PROXY` is set and sets no request timeout. |
| `analyticsOpenpanelCreate({ clientId, clientSecret?, vendor? })`, `AnalyticsOpenpanelOptions` | Posts each event to OpenPanel's `/track` with `fetch` (see "OpenPanel" above). `now` is the clock for the drop warn's throttle. An empty `clientId` or `clientSecret` throws a `TypeError`, as does a `vendor` key other than `apiUrl` or a `vendor.apiUrl` that is not a plain `https` URL. `vendor`'s type is not exported: write the object inline.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `analyticsLoggerCreate({ logger? })`, `AnalyticsLoggerOptions`                                | Logs each event at debug instead, for development and tests. `logger` is anything with a `debug` method (default the Package logger; `null` means the default), so a test passes a plain writer and reads back what it was given.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

</details>

<details><summary><b>In the Template</b></summary>

`src/analytics-open.ts` picks the adapter as in the Example and, with a token, adds a shutdown step named `analytics`. `MIXPANEL_TOKEN` is optional: without it, events go to the debug log and are not sent. `pnpm piece-remove analytics` deletes the piece.

</details>

<details><summary><b>Moving to the mixpanel SDK</b></summary>

`analyticsMixpanelCreate` uses `fetch` only because `mixpanel` 0.19.1 to 0.24.0 throw `HttpsProxyAgent is not a constructor` on `init` whenever `HTTPS_PROXY` is set ([mixpanel-node#252](https://github.com/mixpanel/mixpanel-node/issues/252)). Once a release fixes that:

1. `pnpm add mixpanel` in `packages/analytics`.
2. In `src/analytics-mixpanel.ts`, replace the `post` function with `Mixpanel.init(token, { ...vendor, geolocate: false }).import_batch(events)` (or `track` per event). Wrap the call in try/catch, because the SDK throws on some properties, and keep each send bounded, because the SDK sets no request timeout.
3. Update `src/analytics-mixpanel.test.ts` to stand in for the SDK instead of `fetch`.

Nothing else changes: `Analytics` and `analyticsMixpanelCreate({ token, vendor })` keep their shape, and `vendor` widens to the SDK's init config, so Projects and the Template need no edits, and the change is a minor release.

</details>

<details><summary><b>Mutation score</b></summary>

`pnpm test:mutation` runs [Stryker](https://stryker-mutator.io) over `src/analytics*.ts` (all but the default logger) with the Package's tests and fails below a **floor of 90%**. The score today is 94.70% (125 killed, 7 survived of 132 mutants). The survivors are equivalent: the `", "` separator in the refusal message joins a set that holds the one key `host`, `.finally(() => sending.delete(sent))` only frees a finished send from the set `close()` waits on, and the timer's `clearTimeout`, `timer === undefined` guard and `unref()` only keep an idle timer from firing twice or holding the process open. Raise the floor as tests allow; never lower it to pass. CI runs it for every Package.

</details>

**Needs** a project token (the Template reads `MIXPANEL_TOKEN`). Runs on Mixpanel.
