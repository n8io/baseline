---
"app": major
---

The Template moves to the split authn Packages (#654): `src/server.ts` and the foo context's inbound routes import `authnServerMiddlewareCreate`, `authnServerRoutesCreate` and `authnServerActorRequire` from `@n8io/baseline-authn-server`, and the UI imports `actorContext`, `authnExpiresAtContext` and `authnClientPageActorRequire` from `@n8io/baseline-authn-client` and `authnClientRefreshMiddleware` from `@n8io/baseline-authn-client/browser`. `Actor` and `authnCreate` still come from `@n8io/baseline-authn`.

To upgrade a Project: run `pnpm template-upgrade`; it merges the Template's package.json, which lists the two Packages. Then, in your own code, make the renames in the `@n8io/baseline-authn` changeset: `authnActorRequire` to `authnServerActorRequire` in every route, `authnPageActorRequire` to `authnClientPageActorRequire` in every loader and action, and the `@n8io/baseline-authn/react-router` and `/client` imports to `@n8io/baseline-authn-client` and `@n8io/baseline-authn-client/browser`.
