# @n8io/baseline-feature-flags-server

**Read the Project's feature flags on the server from LaunchDarkly or Flipt, and get each flag's declared fallback whenever it is slow, down or wrong**, so a flag outage never fails a request. The declarations, types and test stand-ins are in [`@n8io/baseline-feature-flags`](https://github.com/n8io/baseline/tree/main/packages/feature-flags).

```sh
pnpm add @n8io/baseline-feature-flags-server @n8io/baseline-feature-flags @launchdarkly/node-server-sdk @launchdarkly/openfeature-node-server @openfeature/server-sdk @opentelemetry/api
```

On Flipt instead, add `@flipt-io/flipt-client-js` and skip the LaunchDarkly and OpenFeature peers: every vendor peer is optional, and each adapter imports only its own.

![A server flag read: when the flag service answers, flags.get returns its value; when it is slow, down or answers the wrong type, flags.get returns the declared fallback and logs a warning, and ready settles connected, failed or timeout without ever rejecting](https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/feature-flags-server.svg)

Browser side: see [`@n8io/baseline-feature-flags-browser`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-browser).

## Guarantees

| You get                  | How                                                                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A read never throws**  | An outage, a wrong type or a missing flag returns the declared fallback and logs `{ flag, key, reason }` at warn, once per outage or flag.                                             |
| **Never blocks boot**    | `ready` settles `connected`, `failed` or `timeout` (default 2000 ms) and never rejects. Until it is `connected`, reads return fallbacks.                                               |
| **Its own context**      | Each instance has its own OpenFeature domain, and `close()` closes only that instance, never OpenFeature's global.                                                                     |
| **Evaluation telemetry** | Each read is a `feature_flag.evaluation` OpenTelemetry log record on the active trace. The context, which may be personal data, never is one.                                          |
| **Only its own peers**   | `/flipt` imports only Flipt's client and `/launch-darkly` only the LaunchDarkly ones, so a Project installs one vendor's peers. The browser and React surfaces are their own Packages. |

## Example

```ts
import { featureFlagsServerLaunchDarklyCreate } from "@n8io/baseline-feature-flags-server/launch-darkly";

const featureFlags = featureFlagsServerLaunchDarklyCreate({
	flags: flagDefs,
	kinds: { actor: "required", customer: "optional" },
	sdkKey: ENV.LAUNCHDARKLY_SDK_KEY,
});
const flags = featureFlags.context({ actor: { id: user.id } });
const redesign = await flags.get("checkoutRedesign"); // boolean
```

Each vendor has its own entry, `/launch-darkly` and `/flipt`, and the package has no root entry. On Flipt the options and the rest are the same:

```ts
import { featureFlagsServerFliptCreate } from "@n8io/baseline-feature-flags-server/flipt";

const featureFlags = featureFlagsServerFliptCreate({
	clientToken: ENV.FLIPT_TOKEN,
	flags: flagDefs,
	kinds: { actor: "required", customer: "optional" },
	url: ENV.FLIPT_URL,
});
```

In tests, use `featureFlagsMemoryCreate({ flags, values })` from `@n8io/baseline-feature-flags/testing`: the same types and fallback rules, no network.

```ts
import { featureFlagsMemoryCreate } from "@n8io/baseline-feature-flags/testing";

await using featureFlags = featureFlagsMemoryCreate({
	flags: flagDefs,
	kinds: { actor: "required", customer: "optional" },
	values: { checkoutRedesign: true },
});
await featureFlags.ready;
const flags = featureFlags.context({ actor: { id: "user-1" } });
await flags.get("checkoutRedesign"); // true
```

Without an SDK key, `featureFlagsFallbackCreate({ flags, kinds })` from `@n8io/baseline-feature-flags` answers every read with the declared fallback.

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                                                                                                                 | Does                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `@n8io/baseline-feature-flags-server/launch-darkly`: `featureFlagsServerLaunchDarklyCreate({ flags, kinds?, sdkKey, vendor?, onFallback?, readyTimeoutMs? })`, `FeatureFlagsServerLaunchDarklyOptions` | The server flags on LaunchDarkly. `vendor` passes its SDK options through. Throws a `TypeError` on an empty `sdkKey` or a bad `readyTimeoutMs`. |

| `@n8io/baseline-feature-flags-server/flipt`: `featureFlagsServerFliptCreate({ flags, url, kinds?, clientToken?, entityKind?, environment?, namespace?, vendor?, onFallback?, readyTimeoutMs?, retryMs? })`, `FeatureFlagsServerFliptOptions` | The server flags on Flipt v2, on its own client in streaming mode. Throws a `TypeError` on an empty `url` or `clientToken`, a bad `readyTimeoutMs` or `retryMs`, or a `vendor` key the options own (`url`, `environment`, `namespace`, `authentication`, `fetchMode`, `updateInterval`). |

</details>

<details><summary><b>Per request</b></summary>

Open one instance per process, then make a handle for each request. A handle holds one complete context and reads every flag for it.

```ts
const flags = featureFlags.context({
	actor: { id: user.id },
	customer: { id: customerId },
});
const redesign = await flags.get("checkoutRedesign"); // boolean
```

Build the handle per request and drop it; never keep a context between requests or users. The server's `get` is asynchronous. `vendor` passes LaunchDarkly's own SDK options (`baseUri`, `proxyOptions`) through, and `readyTimeoutMs` (default 2000) bounds `ready`. `onFallback` replaces the default warn log.

A context with no kinds reaches LaunchDarkly as one anonymous user (`anonymous: true`, key `"anonymous"`), since LaunchDarkly rejects a multi-kind context that has none.

</details>

<details><summary><b>Flipt</b></summary>

Flipt has boolean and variant flags only, so each flag's declared fallback picks how it is read:

| Declared fallback | Flipt flag | The value is                                                                               |
| ----------------- | ---------- | ------------------------------------------------------------------------------------------ |
| boolean           | boolean    | `enabled`                                                                                  |
| string            | variant    | the variant key                                                                            |
| number            | variant    | the attachment object's `value` (`{"value": 3}`), or else a key that spells a number (`3`) |
| object            | variant    | the variant's attachment, which must be an object (a list only where the fallback is one)  |

Flipt v2 takes only an object, a list or null as an attachment, so a number is never a bare attachment. A variant is what Flipt answers, including the flag's default variant when no rule matches (and a disabled flag's default variant). A variant flag with no variant to give (no default variant, no match) reads as the declared fallback without a fallback log. A missing flag, a flag of the other type, or an attachment that is not the declared type is a fallback with a reason, as everywhere.

**Context.** Flipt evaluates one entity per call: the `id` of the `entityKind` entry (default `actor`) is its entity id, and a percentage rollout buckets by it. A context without that kind has the entity id `"anonymous"` (shared by every such context, so a percentage rollout puts them in one bucket), which lets a flag without targeting still evaluate. Every kind, that one too, flattens to the strings Flipt's constraints name: `<kind>.id` and `<kind>.<attribute>` (`actor.plan`, `customer.seats`); a number or boolean becomes its text.

**Start.** The client does not retry its own start, so a start Flipt did not answer (`ready` settles `failed` or `timeout`) is tried again every `retryMs` (default 5000) until it connects; reads are fallbacks until then. `clientToken` is a static token sent as a bearer token. A fresh Flipt on the `local` storage backend has no snapshot until its first flag is written, and answers every read 404, so `ready` settles `failed` or `timeout` and reads are fallbacks until a flag exists; create one and the next retry connects. Flags live in Git: keep the repository on a volume, and run one replica (more would each hold their own copy). The OpenTelemetry provider name is `flipt`.

</details>

<details><summary><b>Shutdown</b></summary>

LaunchDarkly and Flipt keep a stream open, so close the instance when the process stops. `close()` closes only this instance, never OpenFeature's global, and is safe to call twice; `await using` calls it too. The Template registers it as a shutdown step:

```ts
shutdownStepAdd({
	at: "last",
	group: "resources",
	step: { name: "feature flags", close: () => featureFlags.close() },
	steps,
});
```

</details>

<details><summary><b>Telemetry</b></summary>

Each evaluation is recorded as the `feature_flag.evaluation` OpenTelemetry log record (the feature-flag conventions, Release Candidate) through `@opentelemetry/api`, under the instrumentation scope `@n8io/baseline-feature-flags-server`: the flag's key, provider name, reason, the variant (or a boolean or number value) and `error.type`. It carries the active trace, adds nothing to the span, and never records the context. There is no evaluation counter, because the conventions define no metric.

</details>

**Needs**: `@n8io/baseline-feature-flags` for the declarations, `@opentelemetry/api`, and the optional peers of the vendor you use: `@launchdarkly/node-server-sdk`, `@launchdarkly/openfeature-node-server` and `@openfeature/server-sdk`, or `@flipt-io/flipt-client-js`. `LOG_LEVEL` sets the default fallback log. Runs on LaunchDarkly (through OpenFeature) or Flipt (its own client).
