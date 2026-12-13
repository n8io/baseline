# Baseline

Baseline holds the Template (`apps/app`), which Projects are made from, and the `@n8io/baseline-*` Packages.

Glossary terms name everything; keep this import alone on its line:

@CONTEXT.md

[CONTEXT-MAP.md](CONTEXT-MAP.md) lists every glossary; before naming anything in `apps/app`, read [apps/app/CONTEXT-MAP.md](apps/app/CONTEXT-MAP.md) and its glossaries.

## Rules for agents

Detail: [docs/agents/workflow.md](docs/agents/workflow.md).

- Always: plan first for more than one file; a bug fix starts with a committed failing test, never edited after; run the changed code before saying done; `pnpm pre-pr` before a PR.
- Ask first: a new dependency or second pattern; a changed rule, check, budget or ruleset; a new term; unclear requirements.
- Never: skip or weaken a check, merge red CI, retry a flake, commit a secret.
- Caps: 3 CI-fix rounds, then hand to Nate; fresh session after 2 failed corrections.
- Humans only: secrets, 2FA, App grants, rulesets, prod.

## Verify

Use the `.node-version` Node (`fnm use`) and the `packageManager` pnpm.

Raising the minimum Node: edit `.node-version`, then `pnpm node-version-sync && pnpm install`. That rewrites every `engines.node`, `@types/node`, "Node N" in Markdown and the Docker image pins; `test/node-version.test.ts` fails on anything left behind.

- cloud setup: `bash apps/app/scripts/agent-setup.sh` ([apps/app/docs/agents/agent-setup.md](apps/app/docs/agents/agent-setup.md))
- install, format, lint + typecheck: `pnpm install`, `pnpm format`, `pnpm check`
- test (root files): `pnpm test` (needs Docker)
- unit tests: `pnpm test:unit`; `pnpm test` adds `*.redis.test.ts` and `*.postgres.test.ts`
- dead code: `pnpm knip`
- glossary check: `node apps/app/scripts/glossary-check.ts CONTEXT.md .`
- CI `packages` job: `pnpm exec turbo run check test build`; Template changes: [docs/agents/template.md](docs/agents/template.md)
- to ship: `pnpm exec changeset` per Package touched, plus `app` for the Template

## Where does X go

- a concern Projects share: a Package in `packages/`; shared by two, `packages/shared`
- Template wiring or script: `apps/app/src/*-open.ts`, `apps/app/scripts/`
- a lint rule: `apps/app/lint-plugins/*.grit`, in `biome.json`
- a maintainer script: `scripts/`; a decision: `docs/adr/`

## Naming

Follow [apps/app/AGENTS.md](apps/app/AGENTS.md#where-new-work-goes): generic to specific (`postgresPoolCreate`); a value export starts with its file's name (A23).

## Code shape

At most two positional inputs, then one typed object with `?: T | null` optionals (`useMaxParams`). Build a URL with `new URL` and `URLSearchParams` (`url-native`), `sharedUrlPathCreate` for a path and query.

## Tests

- A test sits beside its source as `<name>.test.ts`; one needing a real service names it first.
- Root `test/` checks the Template, its render, the docs and the Packages' metadata, and holds shared service setup; a Package has no `test/`.
- Assert with `expect()` only.

## Read when

- Working in `packages/` (factory, option, schema, test): [docs/agents/packages.md](docs/agents/packages.md)
- Writing a README or diagram: [docs/agents/readmes.md](docs/agents/readmes.md)
- Changing `apps/app` or `.github/workflows/`: [docs/agents/template.md](docs/agents/template.md)
- The project site (`site/`): [docs/agents/site.md](docs/agents/site.md)
- Opening, reviewing or merging a PR: [docs/agents/review.md](docs/agents/review.md)
- Agent docs or a model change: [harness](docs/agents/harness.md); library docs: [libraries](docs/agents/libraries.md)
- A hook or deny rule blocked you: [docs/agents/agent-hooks.md](docs/agents/agent-hooks.md)
- Sandbox, secrets, MCP, skills: [docs/agents/security.md](docs/agents/security.md)
- A new library, pattern, name or decision: [docs/adr/](docs/adr/README.md)

## Walkthroughs

- Creating a Project: [docs/agents/project-create.md](docs/agents/project-create.md)
- Shipping a Package, Template or `app-ci.yml` change: `/release` ([steps](docs/agents/release.md))
- Running a Template upgrade in a Project: `/template-upgrade` ([steps](apps/app/docs/agents/template-upgrade.md))
- Handling dependency updates: [apps/app/docs/agents/dependency-updates.md](apps/app/docs/agents/dependency-updates.md)
