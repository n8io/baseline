# @n8io/baseline-feature-flags-browser

**Read the Project's feature flags in the browser from LaunchDarkly or Flipt, synchronously and live, and get each flag's declared fallback whenever it is slow, down or wrong**, so a flag outage never breaks a page. The declarations, types and test stand-ins are in [`@n8io/baseline-feature-flags`](https://github.com/n8io/baseline/tree/main/packages/feature-flags); the React Provider and hook are in [`@n8io/baseline-feature-flags-react`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-react).

```sh
pnpm add @n8io/baseline-feature-flags-browser @n8io/baseline-feature-flags @launchdarkly/js-client-sdk @openfeature/launchdarkly-client-provider @openfeature/web-sdk
```

On Flipt instead, add `@flipt-io/flipt-client-js` and skip the LaunchDarkly and OpenFeature peers: every vendor peer is optional, and each adapter imports only its own.

![A browser flag read: flags.get reads synchronously from the snapshot the browser holds and is the declared fallback until ready settles connected; a later streamed change to one flag calls only that flag's subscribe listener, and contextSet replaces the whole context](https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/feature-flags-browser.svg)

Server side: see [`@n8io/baseline-feature-flags-server`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-server), which reads the same declarations. A server render returns the declared fallbacks; see [`@n8io/baseline-feature-flags-react`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-react) for hydration.

## Guarantees

| You get                 | How                                                                                                                                 |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Synchronous reads**   | `flags.get(name)` reads from a snapshot the browser already holds. An object flag keeps its reference until its content changes.    |
| **Live updates**        | Streaming is always on; `flags.subscribe(name, listener)` fires only when that flag changed.                                        |
| **A read never throws** | Until `ready` settles `connected`, and whenever the flag service cannot answer, a read returns the declared fallback.               |
| **One whole context**   | One client holds one context; `contextSet` replaces it whole. Each client has its own OpenFeature domain, so clients share nothing. |
| **A CSP that fits**     | `/origins` returns the origins the client reaches, for `connect-src`, and the server imports it without the browser SDKs.           |

## Example

```ts
import { featureFlagsBrowserLaunchDarklyCreate } from "@n8io/baseline-feature-flags-browser/launch-darkly";

const { flags, ready, contextSet } = featureFlagsBrowserLaunchDarklyCreate({
	clientSideId: config.clientSideId, // public by design
	context: { actor: { id: user.id } },
	flags: flagDefs,
	kinds: { actor: "required", customer: "optional" },
});
await ready; // "connected", "failed" or "timeout" (2 s); never rejects
flags.get("checkoutRedesign"); // boolean, synchronous
const stop = flags.subscribe("checkoutRedesign", render); // only when this flag changed
await contextSet({ actor: { id: user.id }, customer: { id: customerId } }); // replaces the whole context
```

Each vendor has its own entry, `/launch-darkly` and `/flipt`, and the package has no root entry. On Flipt, `url` is a same-origin route that adds a read-only token, because the browser's stream cannot send one:

```ts
import { featureFlagsBrowserFliptCreate } from "@n8io/baseline-feature-flags-browser/flipt";

const { flags, ready } = featureFlagsBrowserFliptCreate({
	context: { actor: { id: user.id } },
	flags: flagDefs,
	kinds: { actor: "required", customer: "optional" },
	url: "/flags",
});
```

In tests, use `featureFlagsMemoryClientCreate({ flags, context, values })` from `@n8io/baseline-feature-flags/testing`, with `valuesSet(values)` to push a change.

```ts
import { featureFlagsMemoryClientCreate } from "@n8io/baseline-feature-flags/testing";

const { flags, valuesSet } = featureFlagsMemoryClientCreate({
	context: { actor: { id: "user-1" } },
	flags: flagDefs,
	kinds: { actor: "required", customer: "optional" },
	values: { checkoutRedesign: false },
});
flags.subscribe("checkoutRedesign", render);
valuesSet({ checkoutRedesign: true }); // render runs
```

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                                                                                                                                                     | Does                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@n8io/baseline-feature-flags-browser/launch-darkly`: `featureFlagsBrowserLaunchDarklyCreate({ clientSideId, context, flags, kinds?, onFallback?, readyTimeoutMs?, vendor? })`, `FeatureFlagsBrowserLaunchDarklyOptions`                   | The browser client on LaunchDarkly; returns `{ flags, ready, contextSet, close }`. Streaming is always on. Throws a `TypeError` on an empty `clientSideId` or a `readyTimeoutMs` that is not a whole number of milliseconds from 1 up.                                                                                                                              |
| `@n8io/baseline-feature-flags-browser/origins`: `featureFlagsBrowserLaunchDarklyOrigins({ vendor? })`                                                                                                                                      | The origins the browser client reaches, for the page's CSP `connect-src`. The `/launch-darkly` entry re-exports it.                                                                                                                                                                                                                                                 |
| `@n8io/baseline-feature-flags-browser/flipt`: `featureFlagsBrowserFliptCreate({ context, flags, url, kinds?, entityKind?, environment?, namespace?, vendor?, onFallback?, readyTimeoutMs?, retryMs? })`, `FeatureFlagsBrowserFliptOptions` | The browser client on Flipt v2, in streaming mode; returns `{ flags, ready, contextSet, close }`. Throws a `TypeError` on an empty `url`, a bad `readyTimeoutMs` or `retryMs`, or a `vendor` key the options own (`url`, `environment`, `namespace`, `authentication`, `fetchMode`, `updateInterval`). The entry also re-exports `featureFlagsBrowserFliptOrigins`. |
| `@n8io/baseline-feature-flags-browser/origins`: `featureFlagsBrowserFliptOrigins({ url })`                                                                                                                                                 | The origin of Flipt's `url`, for the page's CSP `connect-src`; none for a relative `url`.                                                                                                                                                                                                                                                                           |

</details>

<details><summary><b>Content Security Policy</b></summary>

If the page sends a Content Security Policy, its `connect-src` must allow the origins the client reaches, or the browser blocks every request and each flag reads as its fallback. `featureFlagsBrowserLaunchDarklyOrigins({ vendor? })` returns them (from `/origins`, which the server imports without the browser SDKs): LaunchDarkly's own (`https://clientsdk.launchdarkly.com`, `https://clientstream.launchdarkly.com`, `https://events.launchdarkly.com`), or the origins of `vendor.baseUri`, `vendor.streamUri` and `vendor.eventsUri` when you set them (a relay, or the EU or federal endpoints). Pass the same `vendor` to both calls.

</details>

<details><summary><b>Flipt</b></summary>

Flipt has boolean and variant flags only, so each flag's declared fallback picks how it is read: a boolean fallback reads a boolean flag; a string one a variant flag's key; a number one the attachment object's `value` (`{"value": 3}`; Flipt v2 takes no bare number as an attachment), or else a key that spells a number; an object one the variant's attachment. A variant is what Flipt answers, including the flag's default variant when no rule matches; a flag with no variant to give reads as the declared fallback. An attachment that is not the declared type is a fallback with a reason.

**Context.** The `id` of the `entityKind` entry (default `actor`) is Flipt's entity id, which a percentage rollout buckets by; a context without it has the entity id `"anonymous"` (shared by every such context, so a percentage rollout puts them in one bucket), which lets a flag without targeting still evaluate. Every kind flattens to `<kind>.id` and `<kind>.<attribute>` strings, which is what a Flipt constraint names. `contextSet` replaces the whole context and calls the subscribers.

**Authentication.** The browser's stream is an `EventSource`, which cannot send an authorization header, so an authenticated Flipt answers it 401. Point `url` at a same-origin route that proxies `/client/v2/**` to Flipt and adds a read-only token: the browser holds no token and Flipt stays private. `vendor.authentication` is refused.

**Start.** A start Flipt did not answer (`ready` settles `failed` or `timeout`) is tried again every `retryMs` (default 5000); reads are fallbacks until it connects.

**CSP.** `featureFlagsBrowserFliptOrigins({ url })` (from `/origins`, which the server imports without Flipt's client) returns the origin for `connect-src`. A relative `url` is the page's own origin and returns none. Flipt's client compiles WebAssembly, which a CSP refuses without `'wasm-unsafe-eval'` in `script-src`, and the client then fails without a word and every flag reads its fallback; add it (`httpSecureHeadersCreate({ scriptSrc: ["'wasm-unsafe-eval'"] })`). LaunchDarkly's client needs none.

**First start.** A fresh Flipt on the `local` storage backend has no snapshot until its first flag is written, so the browser's first read through the route is a 404 and every flag is its fallback until one exists. Updates then arrive on the stream, with no reload.

</details>

<details><summary><b>Fallbacks and telemetry</b></summary>

Every fallback is reported only through the optional `onFallback`, as `{ flag, key, reason }` (the Template passes none, so browser fallbacks are silent). To show two contexts at once, create a second client. The browser client records no OpenTelemetry yet.

</details>

**Needs**: `@n8io/baseline-feature-flags` for the declarations, and the optional peers of the vendor you use: `@launchdarkly/js-client-sdk`, `@openfeature/launchdarkly-client-provider` and `@openfeature/web-sdk`, or `@flipt-io/flipt-client-js`. Runs on LaunchDarkly (through OpenFeature) or Flipt (its own client).
