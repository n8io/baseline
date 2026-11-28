# @n8io/baseline-feature-flags-browser

**Read the Project's feature flags in the browser from LaunchDarkly, synchronously and live, and get each flag's declared fallback whenever it is slow, down or wrong**, so a flag outage never breaks a page. The declarations, types and test stand-ins are in [`@n8io/baseline-feature-flags`](https://github.com/n8io/baseline/tree/main/packages/feature-flags); the React Provider and hook are in [`@n8io/baseline-feature-flags-react`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-react).

```sh
pnpm add @n8io/baseline-feature-flags-browser @n8io/baseline-feature-flags @launchdarkly/js-client-sdk @openfeature/launchdarkly-client-provider @openfeature/web-sdk
```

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
import { featureFlagsBrowserLaunchDarklyCreate } from "@n8io/baseline-feature-flags-browser";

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

In tests, use `featureFlagsMemoryClientCreate({ flags, context, values })` from `@n8io/baseline-feature-flags/testing`, with `valuesSet(values)` to push a change.

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                                                                             | Does                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `featureFlagsBrowserLaunchDarklyCreate({ clientSideId, context, flags, kinds?, onFallback?, readyTimeoutMs?, vendor? })`, `FeatureFlagsBrowserLaunchDarklyOptions` | The browser client on LaunchDarkly; returns `{ flags, ready, contextSet, close }`. Streaming is always on. Throws a `TypeError` on an empty `clientSideId` or a `readyTimeoutMs` that is not a whole number of milliseconds from 1 up. |
| `@n8io/baseline-feature-flags-browser/origins`: `featureFlagsBrowserLaunchDarklyOrigins({ vendor? })`                                                              | The origins the browser client reaches, for the page's CSP `connect-src`. The main entry re-exports it.                                                                                                                                |

</details>

<details><summary><b>Content Security Policy</b></summary>

If the page sends a Content Security Policy, its `connect-src` must allow the origins the client reaches, or the browser blocks every request and each flag reads as its fallback. `featureFlagsBrowserLaunchDarklyOrigins({ vendor? })` returns them (from `/origins`, which the server imports without the browser SDKs): LaunchDarkly's own (`https://clientsdk.launchdarkly.com`, `https://clientstream.launchdarkly.com`, `https://events.launchdarkly.com`), or the origins of `vendor.baseUri`, `vendor.streamUri` and `vendor.eventsUri` when you set them (a relay, or the EU or federal endpoints). Pass the same `vendor` to both calls.

</details>

<details><summary><b>Fallbacks and telemetry</b></summary>

Every fallback is reported only through the optional `onFallback`, as `{ flag, key, reason }` (the Template passes none, so browser fallbacks are silent). To show two contexts at once, create a second client. The browser client records no OpenTelemetry yet.

</details>

**Needs**: `@n8io/baseline-feature-flags` for the declarations, and the peers `@launchdarkly/js-client-sdk`, `@openfeature/launchdarkly-client-provider` and `@openfeature/web-sdk`. Runs on LaunchDarkly, through OpenFeature.
