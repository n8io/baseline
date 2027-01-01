# syntax=docker/dockerfile:1
# One image, three entries, picked by the last argument of the command:
#   server:  the CMD below (build/server/index.js)
# piece-start: queue
#   worker:  ["node", "src/worker.ts"]
#   blocked-keys: ["node", "src/blocked-keys.ts"], run by hand to list or release a blocked Event key
# piece-end: queue
#   migrate: ["node", "src/migrate.ts"]
# NODE_OPTIONS preloads src/preload.ts (secrets, then tracing) for every entry.
# Runner: allow a 30 s grace period; probe /livez and /readyz on HEALTH_PORT (9000);
# run the migrate entry once before rollout; the other entries may then start in any order, and each
# runs as many instances as you need (docs/agents/deploy-kubernetes.md);
# the load balancer must speak HTTP/2 and allow long-lived responses (SSE);
# secrets: give every entry the INFISICAL_* variables, with INFISICAL_ENVIRONMENT=prod (it defaults to dev), and outbound HTTPS to Infisical, which fetches them at
# boot, or set every variable .env.production names in the environment, which needs no identity.
# The HEALTHCHECK below probes /livez with node (the image has no curl) for `docker run` and compose; Kubernetes ignores it and uses its probes.
# Docker runs the entry as PID 1: start it with `docker run --init` or compose `init: true` (compose.yaml does) so zombies are reaped
# and signals forwarded; Kubernetes sets its own command, so an init in the image would not run there. Node 26 ships no corepack, so pnpm is installed by version.
# Alpine (musl) in both stages, so native packages install their musl builds; its shell is BusyBox sh.
# Build: docker build .

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /app
RUN npm install --global pnpm@12.17.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
	pnpm fetch --store-dir /pnpm/store
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
	pnpm install --frozen-lockfile --offline --store-dir /pnpm/store
# The commit being built, which names the release in Error reports; empty without --build-arg.
ARG APP_RELEASE
# BUILD_ENV is optional: the variables only the build needs, such as an upload's token, as .env lines.
RUN --mount=type=secret,id=BUILD_ENV,env=BUILD_ENV \
	pnpm run build
# Production dependencies only, without build-only peers (autoInstallPeers: false in pnpm-workspace.yaml),
# and without source maps and type declarations: Node reads neither (no --enable-source-maps).
# --prefer-offline, not --offline: this is the only step that reads pnpm's store index (fetch already linked
# /app's node_modules), and that index sometimes misses an entry fetch just wrote (#815), so a miss downloads.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
	mkdir /prod \
	&& cp package.json pnpm-lock.yaml pnpm-workspace.yaml /prod/ \
	&& cd /prod \
	&& pnpm install --prod --frozen-lockfile --prefer-offline --store-dir /pnpm/store --package-import-method copy \
	&& find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \) -delete

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
WORKDIR /app
ENV NODE_ENV=production APP_ENV=production
# varlock sends usage events to ph.varlock.dev on every start unless this is set; a production process sends nothing.
ENV DO_NOT_TRACK=1
ENV NODE_OPTIONS="--import /app/src/preload.ts"
COPY --from=build /prod/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY --from=build /app/src ./src
COPY --from=build /app/migrations ./migrations
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/.env.schema /app/.env.production ./
ARG APP_RELEASE
ENV APP_RELEASE=$APP_RELEASE
USER node
EXPOSE 3000 9000
# NODE_OPTIONS is emptied so the probe skips the preload (secrets, tracing). The migrate entry serves no health port and reports unhealthy while it runs.
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
	CMD NODE_OPTIONS= node -e "fetch('http://127.0.0.1:'+(process.env.HEALTH_PORT||9000)+'/livez').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "build/server/index.js"]
