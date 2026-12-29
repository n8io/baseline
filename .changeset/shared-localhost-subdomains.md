---
"@n8io/baseline-shared": patch
---

`sharedUrlIsLoopback` treats a `.localhost` name, such as `app.localhost`, as loopback (RFC 6761). `sdkFetch` and `cliLoginRun` use this helper, so they now also send tokens or client secrets over http to `*.localhost` hosts.
