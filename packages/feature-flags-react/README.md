# @n8io/baseline-feature-flags-react

**Read a feature flag in a React component with the type its declaration gives it, and the declared fallback before the flags are in**, so a server render and hydration never disagree. The declarations are in [`@n8io/baseline-feature-flags`](https://github.com/n8io/baseline/tree/main/packages/feature-flags), and the browser client the Provider takes is in [`@n8io/baseline-feature-flags-browser`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-browser); its server side is [`@n8io/baseline-feature-flags-server`](https://github.com/n8io/baseline/tree/main/packages/feature-flags-server).

```sh
pnpm add @n8io/baseline-feature-flags-react @n8io/baseline-feature-flags react
```

## Guarantees

| You get                   | How                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Typed from one place**  | `featureFlagsReactCreate(flagDefs)` types the Provider and hook from the declarations; a typo in a name does not compile. |
| **No hydration mismatch** | A server render and a hook outside a Provider return the declared fallbacks.                                              |
| **Never stuck**           | The children render once `ready` settles, never forever, and `fallback` shows meanwhile.                                  |
| **Re-renders on change**  | `useFeatureFlag(name)` re-renders only when that flag changed.                                                            |
| **One peer**              | Only `react`. The Provider takes any `FeatureFlagsBrowser`, from any adapter or the memory client.                        |

## Example

```tsx
import { featureFlagsReactCreate } from "@n8io/baseline-feature-flags-react";

export const { FeatureFlagsProvider, useFeatureFlag } =
	featureFlagsReactCreate(flagDefs);

<FeatureFlagsProvider flags={flags} ready={ready}>
	<App />
</FeatureFlagsProvider>;

const redesign = useFeatureFlag("checkoutRedesign"); // boolean
```

In tests, pass the `flags` of `featureFlagsMemoryClientCreate({ flags, context, values })` from `@n8io/baseline-feature-flags/testing`, and push a change with `valuesSet(values)`.

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                | Does                                                                             |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `featureFlagsReactCreate(flagDefs)`, `FeatureFlagsReact`, `FeatureFlagsProviderProps` | Returns `{ FeatureFlagsProvider, useFeatureFlag }`, typed from the declarations. |

</details>

<details><summary><b>Ready and hydration</b></summary>

Make the Provider and hook once, typed from the declarations; the argument is only for its types. `ready` is the awaited status (or a promise that keeps its identity); the children render once it settles, never forever, and `fallback` shows meanwhile. A server render and a hook outside a Provider return the declared fallbacks, so hydration never mismatches. When the app server-renders, `await ready` before `hydrateRoot` so the first client render has the live values.

</details>

**Needs**: `@n8io/baseline-feature-flags` for the declarations, and `react` (peer).
