# @n8io/baseline-feature-flags-server

**Read the Project's feature flags on the server from LaunchDarkly, and get each flag's declared fallback whenever it is slow, down or wrong**, so a flag outage never fails a request. The declarations, types and test stand-ins are in [`@n8io/baseline-feature-flags`](https://github.com/n8io/baseline/tree/main/packages/feature-flags).

```sh
pnpm add @n8io/baseline-feature-flags-server @n8io/baseline-feature-flags @launchdarkly/node-server-sdk @launchdarkly/openfeature-node-server @openfeature/server-sdk @opentelemetry/api
```

## Guarantees

| You get                  | How                                                                                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **A read never throws**  | An outage, a wrong type or a missing flag returns the declared fallback and logs `{ flag, key, reason }` at warn, once per outage or flag.    |
| **Never blocks boot**    | `ready` settles `connected`, `failed` or `timeout` (default 2000 ms) and never rejects. Until it is `connected`, reads return fallbacks.      |
| **Its own context**      | Each instance has its own OpenFeature domain, and `close()` closes only that instance, never OpenFeature's global.                            |
| **Evaluation telemetry** | Each read is a `feature_flag.evaluation` OpenTelemetry log record on the active trace. The context, which may be personal data, never is one. |
| **Only its own peers**   | This Package imports only the server SDKs; the browser and React surfaces are their own Packages.                                             |

## Example

```ts
import { featureFlagsServerLaunchDarklyCreate } from "@n8io/baseline-feature-flags-server";

const featureFlags = featureFlagsServerLaunchDarklyCreate({
	flags: flagDefs,
	kinds: { actor: "required", customer: "optional" },
	sdkKey: ENV.LAUNCHDARKLY_SDK_KEY,
});
const flags = featureFlags.context({ actor: { id: user.id } });
const redesign = await flags.get("checkoutRedesign"); // boolean
```

In tests, use `featureFlagsMemoryCreate({ flags, values })` from `@n8io/baseline-feature-flags/testing`: the same types and fallback rules, no network. Without an SDK key, `featureFlagsFallbackCreate({ flags, kinds })` from `@n8io/baseline-feature-flags` answers every read with the declared fallback.

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                                                            | Does                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `featureFlagsServerLaunchDarklyCreate({ flags, kinds?, sdkKey, vendor?, onFallback?, readyTimeoutMs? })`, `FeatureFlagsServerLaunchDarklyOptions` | The server flags on LaunchDarkly. `vendor` passes its SDK options through. Throws a `TypeError` on an empty `sdkKey` or a bad `readyTimeoutMs`. |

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

</details>

<details><summary><b>Shutdown</b></summary>

LaunchDarkly keeps a stream open and buffers events, so close the instance when the process stops. `close()` closes only this instance, never OpenFeature's global, and is safe to call twice; `await using` calls it too. The Template registers it as a shutdown step:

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

**Needs**: `@n8io/baseline-feature-flags` for the declarations, and the peers `@launchdarkly/node-server-sdk`, `@launchdarkly/openfeature-node-server`, `@openfeature/server-sdk` and `@opentelemetry/api`. `LOG_LEVEL` sets the default fallback log. Runs on LaunchDarkly, through OpenFeature.
