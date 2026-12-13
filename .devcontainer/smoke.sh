#!/usr/bin/env bash
# Smoke test for the devcontainer. Run on a Docker host, from a fresh clone (not a git worktree,
# whose .git points outside the mount): .devcontainer/smoke.sh
set -euo pipefail
cd "$(dirname "$0")/.."

devcontainer() { npx -y @devcontainers/cli@0.92.0 "$@" --workspace-folder .; }

devcontainer up --remove-existing-container
devcontainer exec bash -euo pipefail -c '
	if curl -s -m5 https://example.com >/dev/null; then echo "FAIL: example.com reachable"; exit 1; fi
	echo "example.com blocked"
	if dig +time=2 +tries=1 example.com >/dev/null; then echo "FAIL: DNS reachable"; exit 1; fi
	echo "DNS blocked"
	claude --version
	pnpm check

	node .devcontainer/smoke-api.mjs &
	trap "kill $!" EXIT
	sleep 1
	out=$(ANTHROPIC_BASE_URL=http://127.0.0.1:8787 ANTHROPIC_API_KEY=smoke \
		claude -p smoke --dangerously-skip-permissions </dev/null)
	echo "$out"
	grep -q sandbox-ran <<<"$out" && grep -q blocked <<<"$out"
	echo "smoke passed"
'
