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
# secrets: give every entry the INFISICAL_* variables and outbound HTTPS to Infisical, which fetches them at
# boot, or set every variable .env.production names in the environment, which needs no identity.
# Alpine (musl) in both stages, so native packages install their musl builds; its shell is BusyBox sh.
# Build: docker build .

FROM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS build
WORKDIR /app
RUN npm install --global pnpm@12.17.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
	pnpm fetch --store-dir /pnpm/store
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
	pnpm install --frozen-lockfile --offline --store-dir /pnpm/store \
	&& pnpm run build
# Production dependencies only, cut from the node_modules pnpm fetch already linked, so the store index is
# read once: a second install from the store reads it again, and that read fails intermittently
# (ERR_PNPM_NO_OFFLINE_TARBALL). `pnpm ls --prod` names the production closure from the lockfile, offline,
# so build-only peers stay out (autoInstallPeers: false in pnpm-workspace.yaml). Everything else goes: its
# directories, the links and shims left dangling, source maps and type declarations (Node reads neither,
# no --enable-source-maps).
RUN pnpm ls --prod --depth Infinity --parseable \
		| sed -n 's#.*/node_modules/\.pnpm/\([^/]*\)/.*#\1#p' | sort -u > /tmp/keep \
	&& pnpm ls --prod --depth 0 --parseable \
		| sed -n 's#.*/node_modules/\.pnpm/[^/]*/node_modules/##p' > /tmp/direct \
	&& cd node_modules \
	&& rm -f .modules.yaml .pnpm-workspace-state-v1.json .pnpm/lock.yaml \
	&& (cd .pnpm && for dir in *; do [ "$dir" = node_modules ] || grep -qxF "$dir" /tmp/keep || rm -rf "$dir"; done) \
	&& find . -maxdepth 2 -type l ! -path './.*' | while read -r link; do grep -qxF "${link#./}" /tmp/direct || rm "$link"; done \
	&& find . -type l | while read -r link; do [ -e "$link" ] || rm "$link"; done \
	&& for shim in .bin/*; do [ -e ".bin/$(sed -n 's/^# cmd-shim-target=//p' "$shim")" ] || rm "$shim"; done \
	&& find . -type d -empty -delete \
	&& find . -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \) -delete

FROM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5
WORKDIR /app
ENV NODE_ENV=production APP_ENV=production
ENV NODE_OPTIONS="--import /app/src/preload.ts"
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY --from=build /app/src ./src
COPY --from=build /app/migrations ./migrations
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/.env.schema /app/.env.production ./
USER node
EXPOSE 3000 9000
CMD ["node", "build/server/index.js"]
