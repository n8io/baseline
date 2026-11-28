---
"@n8io/baseline-queue": major
---

The queue's metrics follow the OpenTelemetry naming rules: one entity per name, singular, `.count` for how many there are, and the unit in the `unit` option, not the name. A Worker emits the new names and not the old ones, so change every dashboard and alert that reads them (the instrumentation scope is still `@n8io/baseline-queue`):

| Old name                              | New name                                         | Unit           |
| ------------------------------------- | ------------------------------------------------ | -------------- |
| `baseline.queue.blocked_keys`         | `baseline.queue.blocked_key.count`               | `{key}`        |
| `baseline.queue.blocked_key_age`      | `baseline.queue.blocked_key.age`                 | `s`            |
| `baseline.queue.blocked_key_waiting`  | `baseline.queue.blocked_key.waiting_event.count` | `{event}`      |
| `baseline.queue.blocked_keys_expired` | `baseline.queue.blocked_key.expirations`         | `{expiration}` |

`baseline.queue.dead_letters` keeps its name and unit (`{job}`): a counter of countable things is plural under the same rules.
