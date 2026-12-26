---
"@n8io/baseline-authn": minor
"@n8io/baseline-authn-server": minor
"@n8io/baseline-mcp": minor
"app": minor
---

A person the app's `actorLookup` turns away gets the app's own answer: `authnServerRoutesCreate` takes `refusedRespond(c, { reason, returnTo })`, and shows the sign-in failed page (403) without it. The sign-in leaves no cookies. The API answers 403 `AuthnRefused` and the MCP 403 `access_denied`, because signing in again would not help (#1215).
