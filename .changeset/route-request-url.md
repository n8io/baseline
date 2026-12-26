---
"app": minor
---

A route reads its address from `args.url`: `request.url` under `src/ui` now fails `pnpm check` (`route-request-url`), because it ends in `.data` after a click inside the app and a redirect made from it is a 404. `routerTestArgsCreate` gives its request that raw address, so a route test catches it too (#1271). In a Project, replace `new URL(args.request.url)` with `args.url`.
