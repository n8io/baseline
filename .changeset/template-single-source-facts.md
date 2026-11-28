---
"app": patch
---

Gives three Template facts one source. The foo list page size bounds are `fooListLimit` in `domain/foo.ts`, read by both the Model's input schema and the API's query schema. The UI builds its paths with React Router's typed `href()`, so `routes.ts` is checked against every `/foos` link and redirect. The foo detail page's `FooNotFound` error type is checked against `FooError`. Behaviour is unchanged. On a Template upgrade, take the changes in `foo.ts`, `foo-routes.ts`, `home.tsx`, `foo-list.tsx` and `foo-detail.tsx`, and use `href()` for any path you add.
