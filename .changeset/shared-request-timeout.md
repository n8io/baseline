---
"@n8io/baseline-shared": minor
---

`sharedKeepAlive` also sets the server's `requestTimeout` to 30 s (Node's default is 300 s), so a client that sends a request too slowly gets a 408; a response that streams is not cut by it. The server it takes now needs a `requestTimeout` field.
