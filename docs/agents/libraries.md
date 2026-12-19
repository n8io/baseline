# Libraries

Read the docs below before writing code against a library here; prefer them over memory. Most of these shipped, or changed their API, after your training data ends. When the docs and your memory disagree, the docs win; when the docs and the code disagree, the installed source wins.

Every runtime dependency of the Template has a row, except a companion or small utility of a listed library; `test/libraries-doc.test.ts` names each of those with its reason. Versions are the Template's (`apps/app/package.json`), plus Node (`.node-version`) and pnpm (`packageManager`). `test/libraries-doc.test.ts` fails when a version here drifts from them, so update the row in the same PR that bumps the library. A link ending `llms.txt` is the library's own index for agents; fetch it, then the pages it names.

| Library                       | Version    | Docs                                                           |
| ----------------------------- | ---------- | -------------------------------------------------------------- |
| @biomejs/biome                | ^2.6.10    | https://biomejs.dev/guides/getting-started/                    |
| @flipt-io/flipt-client-js     | ^0.7.0     | https://docs.flipt.io/llms.txt                                 |
| @hono/zod-openapi             | ^1.6.4     | https://hono.dev/llms.txt                                      |
| @launchdarkly/node-server-sdk | ^9.17.3    | https://docs.launchdarkly.com/llms.txt                         |
| @openfeature/server-sdk       | ^1.23.0    | https://openfeature.dev/llms.txt                               |
| @opentelemetry/api            | ^1.10.0    | https://opentelemetry.io/llms.txt                              |
| @react-router/node            | ^8.5.4     | https://reactrouter.com/start/framework/installation           |
| @tailwindcss/vite             | ^4.3.5     | https://tailwindcss.com/docs                                   |
| drizzle-orm                   | 1.0.0-rc.6 | https://orm.drizzle.team/llms.txt                              |
| fast-check                    | ^4.11.0    | https://fast-check.dev/llms.txt                                |
| hono                          | ^5.0.1     | https://hono.dev/llms.txt                                      |
| node                          | 26         | https://nodejs.org/llms.txt                                    |
| orval                         | 8.53.0     | https://orval.dev/llms.txt                                     |
| playwright                    | 1.66.0     | https://playwright.dev/docs/intro                              |
| pnpm                          | 12.17.0    | https://pnpm.io/                                               |
| radix-ui                      | ^1.8.4     | https://www.radix-ui.com/primitives/docs/overview/introduction |
| react                         | ^19.3.1    | https://react.dev/llms.txt                                     |
| react-router                  | ^8.5.4     | https://reactrouter.com/start/framework/installation           |
| shadcn                        | 4.24.1     | https://ui.shadcn.com/llms.txt                                 |
| typescript                    | ^7.0.2     | https://www.typescriptlang.org/docs/                           |
| varlock                       | ^1.26.0    | https://varlock.dev/llms.txt                                   |
| vite                          | ^8.4.2     | https://vite.dev/llms.txt                                      |
| vitest                        | ^5.1.2     | https://vitest.dev/llms.txt                                    |
| zod                           | ^4.6.7     | https://zod.dev/llms.txt                                       |
