# @n8io/baseline-authn-server

## 1.0.0

### Major Changes

- 045c1ef: New Package, split out of `@n8io/baseline-authn` (#654): the `/auth` routes (`authnServerRoutesCreate`), the bearer and cookie middleware (`authnServerMiddlewareCreate`) and `authnServerActorRequire` for a Hono Server. They behave as `authnRoutesCreate`, `authnMiddlewareCreate` and `authnActorRequire` did; see the `@n8io/baseline-authn` changeset for the migration.

### Patch Changes

- Updated dependencies [045c1ef]
- Updated dependencies [18c2f4c]
  - @n8io/baseline-authn@8.0.0
  - @n8io/baseline-logger@4.2.0
