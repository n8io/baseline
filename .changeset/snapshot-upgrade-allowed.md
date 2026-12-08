---
"@n8io/baseline-app": patch
---

CI no longer fails the "Migrations already on main are unchanged" check when only `migrations/*/snapshot.json` changes, so `drizzle-kit up` after a drizzle-kit bump can land.
