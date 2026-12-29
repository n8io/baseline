# @n8io/baseline-feature-flags

**Declare each feature flag once, read it with the type you declared, and get a safe fallback whenever the flag service is slow, down or wrong**, so a flag outage never fails a request or a page.

```sh
pnpm add @n8io/baseline-feature-flags
```

![One flagDefs declaration of flag names, types and fallbacks feeds the typed server client, the browser client, the React hook and the memory test stand-ins, so every surface reads the same types](https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/feature-flags-core.svg)

## Guarantees

| You get                        | How                                                                                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One declaration**            | `featureFlagsDefine` holds every flag's key, fallback and type in one file. Code reads a flag by its camelCase name, and a typo does not compile.                     |
| **Typed reads**                | `false` reads as `boolean`, `10` as `number`, `values` as a union, and `schema` (any Standard Schema) as its output.                                                  |
| **Bad definitions fail early** | An empty or duplicate key, a reserved name, a fallback outside `values` or failing its schema, and an async schema throw when the module loads.                       |
| **A read never throws**        | A wrong type, a value outside `values`, a failing schema, a missing flag, an outage and a closed instance all return the fallback and report `{ flag, key, reason }`. |
| **Never blocks boot**          | `ready` settles `connected`, `failed` or `timeout` and never rejects. Until it is `connected`, reads return fallbacks.                                                |
| **One whole context**          | A context holds one entry per kind (`actor`, `customer`, `worker`). It is replaced whole and never merged or stacked; a required kind left out does not compile.      |
| **Vendor-neutral**             | No public type names a flag service, and this Package has no peers. A vendor is an adapter in its own Package, so a Project installs only the SDKs it uses.           |

## Example

Declare once, in one file:

```ts
import { featureFlagsDefine } from "@n8io/baseline-feature-flags";

export const flagDefs = featureFlagsDefine({
	checkoutRedesign: { key: "checkout-redesign", fallback: false },
	heroCopy: { key: "hero-copy", fallback: "plain", values: ["plain", "bold"] },
});
```

Server: the server Package reads the same `flagDefs` (see [`@n8io/baseline-feature-flags-server`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-server)):

```ts
const handle = featureFlags.context({ actor: { id: user.id } });
const redesign = await handle.get("checkoutRedesign"); // boolean
```

Browser: the browser Package takes the same `flagDefs` (see [`@n8io/baseline-feature-flags-browser`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-browser)):

```ts
const hero = flags.get("heroCopy"); // "plain" | "bold", synchronous
```

In tests, the memory flags are the stand-in: same types and fallback rules, values by flag name, no network. `featureFlagsMemoryClientCreate` is the browser one, with `subscribe`, `contextSet` and `valuesSet`.

```ts
import { featureFlagsMemoryCreate } from "@n8io/baseline-feature-flags/testing";

await using featureFlags = featureFlagsMemoryCreate({
	flags: flagDefs,
	values: { heroCopy: "bold" },
});
await featureFlags.ready;
await featureFlags.context({}).get("heroCopy"); // "bold"
```

## Reference

<details><summary><b>Declare the flags</b></summary>

Declare every flag once, in one file (the Template's is `src/flags.ts`). The property name is how code reads the flag; `key` is its key in the flag service, the same in every environment, written here and nowhere else.

```ts
import {
	type FlagValue,
	featureFlagsDefine,
} from "@n8io/baseline-feature-flags";

export const flagDefs = featureFlagsDefine({
	checkoutRedesign: { key: "checkout-redesign", fallback: false },
	maxExports: { key: "max-exports", fallback: 10 },
	heroCopy: { key: "hero-copy", fallback: "plain", values: ["plain", "bold"] },
	banner: { key: "banner", fallback: { text: "" }, schema: bannerSchema }, // any Standard Schema
});
export type HeroCopy = FlagValue<typeof flagDefs.heroCopy>; // "plain" | "bold"
```

Choose the fallback as the safe value when the flag service is down: off, closed, the old behaviour. A string with a closed set of answers takes `values`; an object takes `schema`. Never cast a flag's value.

</details>

<details><summary><b>The surfaces</b></summary>

This Package holds what every surface shares: the declarations, the types, the fallback flags and the memory stand-ins. Each surface is its own Package, so each declares only the peers it imports:

| Surface                | Package                                                                                                             | Peers                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Declarations and tests | `@n8io/baseline-feature-flags`                                                                                      | none                                                                                                                      |
| Server                 | [`@n8io/baseline-feature-flags-server`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-server)   | `@launchdarkly/node-server-sdk`, `@launchdarkly/openfeature-node-server`, `@openfeature/server-sdk`, `@opentelemetry/api` |
| Browser client         | [`@n8io/baseline-feature-flags-browser`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-browser) | `@launchdarkly/js-client-sdk`, `@openfeature/launchdarkly-client-provider`, `@openfeature/web-sdk`                        |
| React                  | [`@n8io/baseline-feature-flags-react`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-react)     | `react`                                                                                                                   |

Up to 2.x the surfaces were subpaths of this Package (`/launchdarkly`, `/launchdarkly/client`, `/launchdarkly/origins`, `/react`), with eight optional peers on it. The migration is in this Package's CHANGELOG for 3.0.0.

</details>

<details><summary><b>Write an adapter</b></summary>

`@n8io/baseline-feature-flags/adapter` is for adapter Packages, not for a Project. An adapter turns a flag service into a source and hands it to the engine, which owns the fallback rules, the reports and the lifecycle:

- `featureFlagsServerCreate({ flags, source, onFallback?, onEvaluation?, onRecovered? })` takes a `FeatureFlagsServerSource` (`read({ context, fallback, key })`, `ready`, `close()`) and returns `FeatureFlags`.
- `featureFlagsClientCreate({ flags, source, onFallback? })` takes a `FeatureFlagsClientSource` (a synchronous `read`, `subscribe`, `contextSet`, `ready`, `close()`) and returns a `FeatureFlagsClient`.
- A source answers each read with a `FeatureFlagRead`; `onEvaluation` receives a `FeatureFlagEvaluation` per read. `featureFlagsContextFreeze(context)` gives the `FeatureFlagContextResolved` a source sees.
- `featureFlagsOptionsStringRequire`, `featureFlagsOptionsTimeoutMsResolve` and `featureFlagsOptionsDomainCreate` check a factory's key and `readyTimeoutMs`, and name its own OpenFeature domain, the same way in every adapter.
- `@n8io/baseline-feature-flags/adapter-flipt` holds the Flipt adapters' shared mapping, kept off the neutral `/adapter` so a vendor swap leaves it alone: `featureFlagsFliptContext({ context, entityKind })` and `featureFlagsFliptRead({ attributes, entityId, evaluator, fallback, key })` (`FeatureFlagsFliptContextResolved`, `FeatureFlagsFliptEvaluator`, `FeatureFlagsFliptRequest`): the context becomes an entity id (`featureFlagsFliptContextEntityIdAnonymous` when the kind is absent) and flat strings, and the fallback's type picks the evaluation. `featureFlagsFliptTestEvaluatorCreate({ flagOf })`, `featureFlagsFliptTestEvaluatorFlagOf(value)` and `FeatureFlagsFliptTestFlag` (from `/test-contracts`, workspace-only) stand in for Flipt's client in an adapter's tests, shaped from its real answers.

</details>

<details><summary><b>Extending kinds: customer, worker</b></summary>

A kind is one type of thing a flag can target. The Template declares `actor`; adding another takes three steps, and the compiler finds every call that needs it.

1. Add it to `kinds` where the adapter is created: `kinds: { actor: "required", customer: "optional", worker: "optional" }`.
2. In the flag service, create a context kind with the same name (LaunchDarkly: Contexts, Context kinds, create `customer`).
3. Pass it in the context where it applies: `featureFlags.context({ actor, customer: { id: customerId } })`, or `featureFlags.context({ worker: { id: jobId } })` in a background job.

A `"required"` kind left out of a context does not compile; an `"optional"` one may be. Make required only the kinds every context has: a job with no user needs `actor` to be optional. Add the same `kinds` to the browser client, and pass the whole context to `contextSet` when it changes.

</details>

<details><summary><b>Choosing a vendor: LaunchDarkly or Flipt</b></summary>

The flags, kinds and reads are the same on both; a Project installs only its vendor's peers. In the Template, `FLIPT_URL` set selects Flipt (it wins when both are set), else `LAUNCHDARKLY_SDK_KEY` selects LaunchDarkly, else every flag answers its fallback. The choice lives in two files, `src/feature-flags-open.ts` (the Server, the CSP origins and the `/flags` route) and `src/feature-flags-browser-open.ts` (the browser); no other file names a vendor. Flipt's setup, tokens and deploy are in the Template's `docs/agents/deploy.md`; the mapping from a context and a declared fallback to a Flipt read is in the [server](https://github.com/n8io/baseline/tree/main/packages/feature-flags-server) and [browser](https://github.com/n8io/baseline/tree/main/packages/feature-flags-browser) READMEs.

What Flipt does not do that LaunchDarkly does:

- **One entity per read.** A multi-kind context is not targeted as one: the `actor` entry is Flipt's entity id and every other kind is only a string attribute (`<kind>.<attribute>`), so a rule cannot target a `customer` by its own id.
- **No experiments, metrics, guarded rollouts or approvals.** Flipt (self-hosted, free tier) has boolean and variant flags with rules, segments and rollouts. Merge proposals, GPG signing and secret managers are paid.
- **No bare number or object flag type.** A number or object is a variant with an attachment object (`{"value": 3}` for a number).

</details>

<details><summary><b>Errors, fallbacks and telemetry</b></summary>

`featureFlagsDefine` throws a `TypeError` when the module loads for a bad definition. After that nothing throws: `create` never throws, `get` never throws, and `ready` never rejects. Every fallback is reported as `{ flag, key, reason }`, with `reason` one of `closed`, `notFound`, `notInValues`, `notReady`, `schemaFailed`, `vendorError`, `wrongType`; the server adapter (`-server`) logs it at warn, and the browser adapter (`-browser`) reports it only through the optional `onFallback` (the Template passes none, so browser fallbacks are silent). On the server a missing flag is reported once per flag; a wrong type, a value outside `values` or a failing schema once per flag until it reads well again or fails for another of these three reasons; an outage once when it starts (with an info line when the service answers again), and `closed` and `notReady` are silent.

Each evaluation by the LaunchDarkly server adapter in `@n8io/baseline-feature-flags-server` is recorded as the `feature_flag.evaluation` OpenTelemetry log record (the feature-flag conventions, Release Candidate) through `@opentelemetry/api` (the fallback and memory flags record nothing): the flag's key, provider name, reason, the variant (or a boolean or number value) and `error.type`. It carries the active trace, adds nothing to the span, and never records the context, which may be personal data. The browser client records no OpenTelemetry yet, and there is no evaluation counter, because the conventions define no metric.

</details>

<details><summary><b>Exports</b></summary>

| Export                                                                                                                                                                                                                                                                                                                    | Does                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `featureFlagsDefine({ name: { key, fallback, values?, schema? } })`, `FeatureFlagDefinition`, `FeatureFlagDefinitions`                                                                                                                                                                                                    | Declares the Project's flags. Returns them typed and frozen. Throws a `TypeError` for an empty or duplicate `key`, a reserved name, a fallback outside `values` or failing `schema`, `values` with `schema`, and an async `schema`. |
| `FlagValue<D>`                                                                                                                                                                                                                                                                                                            | The type a flag reads as: `FlagValue<typeof flagDefs.heroCopy>`.                                                                                                                                                                    |
| `FeatureFlags`, `FeatureFlagsHandle`                                                                                                                                                                                                                                                                                      | The server's flags: `context({ actor, customer })` returns a handle whose `get(name)` is async. `ready`, `close()` and `await using` sit beside the flags.                                                                          |
| `FeatureFlagsClient`, `FeatureFlagsBrowser`                                                                                                                                                                                                                                                                               | The browser's flags: `flags.get(name)` is synchronous, `flags.subscribe(name, listener)` fires only when that flag changed, and `contextSet(context)` replaces the whole context.                                                   |
| `FeatureFlagContext`, `FeatureFlagKinds`, `FeatureFlagContextEntry`, `FeatureFlagAttributes`                                                                                                                                                                                                                              | A context is `{ kind: { id, attributes? } }`. Kinds are declared `"required"` or `"optional"` where the adapter is created.                                                                                                         |
| `FeatureFlagFallback`, `FeatureFlagFallbackReason`, `FeatureFlagsReadyStatus`, `FeatureFlagsOnFallback`                                                                                                                                                                                                                   | What is reported when a read returns the fallback, and how `ready` settles.                                                                                                                                                         |
| `featureFlagsFallbackCreate({ flags, kinds? })`, `FeatureFlagsFallbackOptions`                                                                                                                                                                                                                                            | Server flags that answer every read with the declared fallback, for a Project with no flag service key.                                                                                                                             |
| `@n8io/baseline-feature-flags/adapter`: `featureFlagsServerCreate({ flags, source, kinds?, onFallback?, onEvaluation?, onRecovered? })`, `FeatureFlagsServerSource`                                                                                                                                                       | The server engine an adapter Package wraps: the fallback rules, reports and lifecycle over a source.                                                                                                                                |
| `@n8io/baseline-feature-flags/adapter`: `featureFlagsClientCreate({ flags, source, kinds?, onFallback? })`, `FeatureFlagsClientSource`                                                                                                                                                                                    | The browser engine an adapter Package wraps.                                                                                                                                                                                        |
| `@n8io/baseline-feature-flags/adapter`: `FeatureFlagRead`, `FeatureFlagEvaluation`, `featureFlagsContextFreeze(context)`, `FeatureFlagContextResolved`                                                                                                                                                                    | What a source answers, what an evaluation report holds, and the frozen context a source reads.                                                                                                                                      |
| `@n8io/baseline-feature-flags/adapter`: `featureFlagsOptionsStringRequire({ factory, name, value })`, `featureFlagsOptionsTimeoutMsResolve({ factory, readyTimeoutMs })`, `featureFlagsOptionsDomainCreate()`                                                                                                             | An adapter factory's checks: a non-empty key and `readyTimeoutMs` (default 2000), each throwing a `TypeError`, and a name for its own OpenFeature domain.                                                                           |
| `@n8io/baseline-feature-flags/testing`: `featureFlagsMemoryCreate({ flags, kinds?, values?, ready?, onFallback? })`, `FeatureFlagsMemoryOptions`, `FeatureFlagMemoryValues`                                                                                                                                               | The server flags in memory. `values` is typed per flag, or a function of the context.                                                                                                                                               |
| `@n8io/baseline-feature-flags/testing`: `featureFlagsMemoryClientCreate({ flags, kinds?, context, values?, ready?, onFallback? })`, `FeatureFlagsMemoryClient`, `FeatureFlagsMemoryClientOptions`, `FeatureFlagsMemoryClientValues`                                                                                       | The browser client in memory, with `valuesSet(values)` to push a change.                                                                                                                                                            |
| `@n8io/baseline-feature-flags/test-contracts` (in this repository only, never published): `featureFlagsServerContractRun`, `FeatureFlagsServerContractHarness`, `featureFlagsClientContractRun`, `FeatureFlagsClientContractHarness`, `FeatureFlagsClientContractValues`, `featureFlagsTestDefs`, `featureFlagsTestKinds` | The contract cases every adapter Package's tests run against its adapter, and the test flags they use. They import Vitest, so the subpath is in `exports` but not in `publishConfig.exports`.                                       |

</details>

**Needs**: `@standard-schema/spec` (types only). No peers: the server, browser and React surfaces are the `-server`, `-browser` and `-react` Packages, each with only the peers it imports.
