---
"@n8io/baseline-authn-client": major
---

New Package, split out of `@n8io/baseline-authn` (#654): `actorContext`, `authnExpiresAtContext` and `authnClientPageActorRequire` for loaders and actions, and on `/browser` the refresh middleware `authnClientRefreshMiddleware`. They behave as the old `/react-router` and `/client` subpaths did; see the `@n8io/baseline-authn` changeset for the migration.
