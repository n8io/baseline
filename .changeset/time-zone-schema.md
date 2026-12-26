---
"app": minor
---

`src/time-zone-schema.ts` gives a Model a time zone field: `timeZoneSchema` takes an IANA name, and `domain/` may import it (A2). It holds the `catch` that `Intl` needs, so `domain/` still has none (A27) (#1214).
