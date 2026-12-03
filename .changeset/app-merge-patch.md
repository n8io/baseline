---
"app": major
---

A PATCH body is now a JSON Merge Patch (RFC 7396, ADR 0014): `fooUpdateRoute` declares it under `application/merge-patch+json`, every field is optional, a field left out stays, and `null` clears a nullable field. `fooUpdate` takes an optional `name`, so `{}` is a valid patch that changes nothing but `updatedAt`. The generated SDK sends `Content-Type: application/merge-patch+json`, and `scripts/api-shape.ts` reports a PATCH whose body is not declared that way. `pnpm api-check` reads a base document's `application/json` PATCH body as the media type it became, so the move itself is not a breaking change (`scripts/api-check-patch.ts`).

To upgrade a Project: in each `*-routes.ts`, change the update route's `request.body.content` key from `"application/json"` to `"application/merge-patch+json"`, make the body schema's fields `.optional()` (a nullable field `.nullish()`), make the matching Use case input and Model function accept the missing fields and keep the stored value, send `application/merge-patch+json` from any hand-written PATCH call, copy `scripts/api-check-patch.ts` and its use in `scripts/api-check.ts`, and run `pnpm sdk-generate`.
