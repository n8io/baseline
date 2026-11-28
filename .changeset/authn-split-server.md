---
"@n8io/baseline-authn-server": major
---

New Package, split out of `@n8io/baseline-authn` (#654): the `/auth` routes (`authnServerRoutesCreate`), the bearer and cookie middleware (`authnServerMiddlewareCreate`) and `authnServerActorRequire` for a Hono Server. They behave as `authnRoutesCreate`, `authnMiddlewareCreate` and `authnActorRequire` did; see the `@n8io/baseline-authn` changeset for the migration.
