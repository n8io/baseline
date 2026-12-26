---
"@n8io/baseline-authn": minor
"@n8io/baseline-authn-server": patch
"app": minor
---

`authnCreate` takes an optional `actorLookup`, one function that turns the provider's Actor into the app's own, such as a user id and roles from its own table. It gets the issuer, the claims and the mapped Actor; `{ refused: reason }` turns the person away, and a throw is an outage. `authnTestBearerCreate` takes it too. In the Template, `server.ts` holds the sign-in options once and the MCP reuses them, so a person is the same Actor on pages, the API and the MCP (#1215).
