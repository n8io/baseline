# Runtime notes

Read when deploying a Project or changing how it runs.

- Secrets: either give each entry `INFISICAL_PROJECT_ID`, `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET`, `INFISICAL_ENVIRONMENT=prod` (it defaults to `dev`, so only a deploy reads production) (a machine identity with Universal Auth and read access), `INFISICAL_SITE_URL` for a self-hosted Infisical, and outbound HTTPS to Infisical, which fetches them at boot from that environment, or set every variable `.env.production` names in the runner's environment, which needs no identity and never calls Infisical.
- On a CI platform, the Infisical plugin can sign in with OIDC (`identityId`) instead of a client secret. Another secret store is a plugin swap in `.env.schema`'s header.
- Use 5 to 15 minute access tokens.
- Use `parentbased_traceidratio` sampling for busy services.
- Set `OTEL_LOGS_EXPORTER=none` when stdout is already shipped.
- Recommend the OpenTelemetry Collector `redaction` processor as a second line of defence behind the app's own privacy rules.
- The runner must allow a 30 s grace period.
- Run `pnpm migrate` once before the new version starts, with the Worker's variables. The Server and the Worker may then start in any order, and each scales to many instances.
- The load balancer must speak HTTP/2 and allow long-lived responses (live updates use SSE).
- Probe `/livez` and `/readyz` on `HEALTH_PORT` (9000).
- Set `APP_URL` to the Server's public origin (`https://app.example`, no path): sign-in redirect URIs and the CSRF check use it, and the request's Host and `x-forwarded-proto` are ignored. In production it is an `infisical()` reference; whatever starts the Server on another `PORT` sets a matching `APP_URL`.
- The load balancer or edge rate-limits requests; the app does not.
- `image-budget.json` caps the production image; CI's `image` job prints `Image: N MB` and fails above it. Set it to that size plus about 10%, and lower it after `pnpm piece-remove`. The Dockerfile deletes source maps and type declarations from the production `node_modules`. A Project whose production dependency reads either at run time (the TypeScript compiler reads its `lib.*.d.ts`) excludes that package in the `find` line. The image is Alpine (musl): a production dependency with a native binary needs a musl build, or the Project keeps `node:26-slim`.
- `.github/workflows/image-publish.yml` pushes the image to ghcr.io on a `v*` tag or by hand, and `deploy/kubernetes.yaml` is the smallest manifest that runs it (migrate Job, Server, Worker). Delete either to deploy another way.
- More than one instance, or Kubernetes (probes, pool sizing, PgBouncer, rollouts, outages): [deploy-kubernetes.md](deploy-kubernetes.md).

## Backup and restore

Read when a Project goes to production: a backup nobody has restored is not a backup.

- Back up Postgres with the platform's point-in-time recovery (managed Postgres) or a nightly `pg_dump --format=custom` kept off the database host, and keep the queue schema in it (it lives in the same database). Redis holds cache only; do not back it up.
- Test the restore before launch and every quarter: restore the newest backup into a scratch database (`pg_restore --dbname=<scratch> --no-owner <file>`), run `pnpm migrate` against it (it must change nothing), and read a few rows. Record the date and the time the restore took in the runbook. A restore that was never run is a risk to name, not a plan.
- Before a destructive migration (one with a `destructive.md`), take a backup and note its id in that file.
- An agent never restores into, or reads from, production: it restores into a scratch database it was given.

## Running locally next to another Project

- `compose.yaml` publishes Postgres, Redis, the Server and the health port on `POSTGRES_HOST_PORT`, `REDIS_HOST_PORT`, `SERVER_HOST_PORT` and `HEALTH_HOST_PORT`. `.env.schema` holds this Project's own values (derived from its name, 20000 to 29999); change them there on a clash. `pnpm dev` serves on the next two, `PORT` and `HEALTH_PORT` in `.env.development` (change those too on a clash), and runs the Worker on `HEALTH_PORT + 1`. Integration tests claim the ports they boot Servers on from 30000 to 31383 (`test/integration/integration-port-claimer.ts`), so two Projects' runs never share one. Every compose command runs as `pnpm exec varlock run -- docker compose`, which sets `COMPOSE_PROJECT_NAME`, so use `pnpm dev`, `pnpm dev:reset` (stops the stack and deletes its volumes) or that form, never bare `docker compose`.
- A linked git worktree is its own dev instance, `<project>-<worktree folder>`: its first `pnpm dev` or `pnpm dev:reset` writes its compose project and ports (from that name) to `.env.development.local` and never changes them; edit a port there on a clash. It gets its own containers, volumes and data, and `pnpm test:integration` there uses them. Open the URL `pnpm dev` prints, `http://<instance>.localhost:<PORT>/`, so each instance keeps its own cookies; a real issuer (`AUTHN_ISSUER_URL`) in development needs that URL's `/auth/callback` registered. Run `pnpm dev:reset` there before `git worktree remove`. The original checkout keeps the Project's name and ports.
- `IMAGE_REGISTRY` prefixes the image names (`mirror.gcr.io/library/` when Docker Hub rate-limits). Integration tests use `INTEGRATION_DATABASE_URL` and `INTEGRATION_CACHE_URL` and touch no other Postgres: their template database is `<project>_template`, dropped only when it carries this Project's comment.

## Flipt as the feature flag service

Read when a Project uses Flipt v2 (`FLIPT_URL` set) instead of LaunchDarkly; `src/feature-flags-open.ts` picks it, and Flipt wins when both are configured.

- Locally: `pnpm exec varlock run -- docker compose up -d --wait flipt` starts it from `compose.yaml` (`docker.flipt.io/flipt/flipt:v2`, config `deploy/flipt/default.yml` mounted at `/etc/flipt/config/default.yml`, flags in a Git repository on the named volume `flipt`, which `docker restart`, `up` and a recreate keep and `pnpm dev:reset` deletes; port `FLIPT_HOST_PORT`, derived per Project like the others). Set `FLIPT_URL=http://localhost:<FLIPT_HOST_PORT>` (8080 in the Template) in `.env.development.local`; the dev tokens are in `.env.development`. `pnpm test:integration` starts it (`scripts/services-up.ts`, `--profile flipt`) and runs `src/feature-flags-open.flipt.test.ts` against it; CI starts it under varlock the same way.
- Access: Flipt requires a token (`authentication.required: true`, `methods.token.storage.tokens.<id>.credential`). Two tokens: `FLIPT_TOKEN`, the Server's flag client, and `FLIPT_BROWSER_TOKEN`, which the Server's `/flags` route adds for the browser. Both are Infisical secrets: add `FLIPT_TOKEN=infisical()` and `FLIPT_BROWSER_TOKEN=infisical()` to `.env.production`, create both secrets in the Infisical project, and put the same values in Flipt's config. Flipt's static tokens carry no scope, so the browser token is read-only because of the route: only a signed-in Actor's GET under Flipt's `/client/v2/` and `/internal/v1/evaluation/snapshot/` goes through, and Flipt itself never leaves the private network. Create and edit flags with a person's token or Flipt's UI, not these.
- The browser never talks to Flipt: its `EventSource` cannot send an authorization header, so the page's flag client reads `/flags/**` on the Server's own origin (CSP `connect-src` stays `'self'`). The route passes the Server-Sent Events stream through unbuffered; a load balancer in front must not buffer or time out `/flags` earlier than it does `/api` live updates (see above).
- Run one replica (`deploy/flipt/kubernetes.yaml`, `replicas: 1`, `Recreate`). Flipt v2 keeps flags in Git. `storage.default.backend` (`type: local`, `path: /var/opt/flipt/default`) puts that repository on disk; without it Flipt keeps it in memory and a restart loses every flag. The manifest mounts a PVC (`flipt-data`) there, so the flags survive a pod restart. Replicas that each hold a local repository would disagree, so for more than one replica set `storage.default.remote` (and `credentials`) in the config Secret: each syncs it on its own `poll_interval`, so they can still answer from different commits for a moment. The Server's flag client has its own copy and streams the change, so a short outage of the one replica only means every flag reads its last state (or its fallback before the first start). Let the Server's NetworkPolicy egress reach port 8080.
- First start: a Flipt on the `local` backend has no snapshot until its first flag is written, so every read (the Server's and the browser's) is a 404 and each flag reads its fallback. Create a flag in Flipt's UI (or with the MCP server below) once; the Server's retry and the browser's stream pick it up.
- Flipt v2's merge proposals, GPG signing and secret managers are paid features; streaming, environments and token auth are not.
- For an agent: [`@flipt-io/mcp-server-flipt-v2`](https://www.npmjs.com/package/@flipt-io/mcp-server-flipt-v2) lets one read and change flags in a dev Flipt.
