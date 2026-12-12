# Agentic-first codebase checklist

Research date: 2026-12-12. Question: what are the best practices and best-established patterns for a full-stack codebase that AI coding agents write and maintain, with humans directing and reviewing?

This file is the outside-world yardstick. It was built from external sources only and has **not** been compared against this repository. The comparison is a separate, later step: mark each item pass, fail or not applicable against the real repo.

## How this was made

Three researchers (Claude Sonnet, Opus and Fable) worked independently from the same brief, without seeing each other's work and without reading this repository. Each gathered its own sources and wrote its own checklist (31, 68 and 91 sources). This file merges the three.

- **Found by** shows which researchers raised an item: `S` Sonnet, `O` Opus, `F` Fable. `S O F` means all three arrived at it independently. A single letter means only one did, which is a reason to read it more sceptically, not a reason to drop it.
- **Evidence** is about the sources, not the researchers:
  - `strong`: several independent sources agree, or there is empirical data.
  - `moderate`: several practitioner or vendor sources agree, without independent measurement.
  - `weak`: one source, or opinion.
  - Where the researchers graded an item differently, the lower grade is used unless the higher one cited data the other lacked.
- Citations are keys in square brackets that resolve in [Sources](#sources).

Limits to keep in mind:

- Most production evidence comes from parties with a stake in the result (AI labs, agent vendors, companies promoting their platforms). Their numbers are self-reported. Treat percentages as directional.
- Many academic papers were read at abstract level only. Those are marked in the source list.
- The field moves fast. Several practices that were standard in 2025 are now advised against (see [C15](#c15-practices-that-expired-with-newer-models)). Anything about prompting technique should be re-tested when the model changes.
- Three load-bearing claims were re-fetched during consolidation and matched: the ETH context-file study abstract [eth-agentsmd], the 15x token figure [anthropic-multi], and the Thoughtworks mutation testing ring [tw-mutation]. The rest rests on the researchers' own reads.

## The short version

These are the conclusions all three researchers reached independently. If the comparison step can only look at ten things, look at these.

1. **Deterministic guardrails beat prose.** Tests, types, linters, hooks, sandboxes and CI are what make agents reliable. A rule that must hold every time belongs in a check, not in an instruction file.
2. **Give the agent a pass/fail check it can run, and have the tooling enforce completion.** This is the most consistently endorsed practice across every kind of source.
3. **Keep the instruction file short and limited to what the code cannot show.** The best controlled study found context files did not raise task success and added over 20% cost, and that repository overviews did not help. They do help for exact commands, non-standard conventions and APIs newer than the model.
4. **Passing tests is not enough, and agents weaken tests when allowed.** Protect existing tests from the authoring agent and measure test quality beyond coverage.
5. **Review is the new bottleneck.** Generation outpaces verification. Small single-purpose PRs, evidence attached to PRs, and a written risk-tiered review policy are the supported responses.
6. **Parallelise only independent work, in isolated checkouts with isolated runtime state.** Worktrees do not isolate ports, databases or env files.
7. **Contain agents by construction.** Sandbox with filesystem and network limits, no production credentials, and never combine private data, untrusted input and an outbound channel in one agent.
8. **Entropy is the best-replicated quality problem.** Agents duplicate, under-reuse and raise complexity over time. A recurring cleanup process and trend metrics are needed.
9. **Fix the harness, not just the output.** When an agent repeats a mistake, the correction lands as a lint rule, test, hook or instruction line.
10. **Measure outcomes on your own repo.** Self-reported speedup, PR counts and public benchmark scores are all unreliable.

---

## A. Checklist

### A1. Agent-facing documentation and context

| # | Item | Evidence | Found by |
|---|---|---|---|
| 1.1 | A root agent instruction file (AGENTS.md or tool equivalent) is committed and loaded automatically. It is the cross-tool convention under the Agentic AI Foundation. Its existence is a baseline, not proof of quality (see C1). [agents-md] [codex-agentsmd] [copilot-bp] [amp-agentsmd] | moderate | S O F |
| 1.2 | The root file is short: under about 200 lines, ideally near 100. It is a map that points to deeper docs. OpenAI's large file "crowded out task context" and rotted; Codex stops loading at 32 KiB combined. [openai-harness] [anthropic-bp] [humanlayer] [tw-bloat] [codex-agentsmd] [chroma] | strong | S O F |
| 1.3 | The root file holds only what an agent cannot infer from the code: exact commands, non-obvious conventions, misleading areas, decisions made elsewhere, repeated corrections. Anthropic's test per line: "Could it find this by reading the code?" [anthropic-bp] [eth-agentsmd] [bockeler-context] [cursor-bp] | strong | S O F |
| 1.4 | Exact install, build, test (including one test), lint and typecheck commands appear near the top, with flags. [anthropic-bp] [agents-md] [github-agentsmd] [agent-readmes] [cursor-bp] | strong | S O F |
| 1.5 | The file has no generic architecture or file-tree overview that restates what the code shows. Measured as unhelpful and now on Anthropic's "stop doing" list. A short pointer map is compatible; a prose tree is not (see C2). [eth-agentsmd] [anthropic-bp] | moderate | S O F |
| 1.6 | Area-specific guidance lives in nested or path-scoped files or an indexed docs folder, loaded on demand, not in the root file. Stripe applies almost all rules conditionally by subdirectory. [agents-md] [anthropic-bp] [stripe-1] [stripe-2] [copilot-bp] [copilot-instructions] [vercel-evals] [bockeler-context] [tw-radar] | strong | S O F |
| 1.7 | Repeatable procedures (release, migration, runbooks) are on-demand skills or referenced docs, and side-effecting ones are human-invoked only. Caveat: Vercel measured skills going un-invoked in 56% of runs, so anything the agent must always know stays always-loaded (see C5). [anthropic-bp] [cursor-bp] [codex-bp] [vercel-evals] [agentskills] | moderate | S O F |
| 1.8 | Each instruction traces to an observed, repeated agent mistake. Rules are added after failures, not speculatively. [hashimoto-journey] [cursor-bp] [anthropic-bp] [github-agentsmd] [bockeler-context] | moderate | S O F |
| 1.9 | Instructions and agent docs are kept fresh mechanically: a CI check or recurring doc-gardening agent flags stale paths, dead links and contradictions. In one six-week case study stale docs were the largest class of agent failures (48 of 118) and an LLM audit caught only about half. [aliabadi] [openai-harness] [anthropic-bp] [tw-radar] | moderate | S O F |
| 1.10 | Instructions are pruned on a schedule and re-tested when the model changes. [anthropic-bp] [anthropic-harness-design] [tw-bloat] | moderate | O F |
| 1.11 | Rules that must hold every time are not left as prose. They are a hook, deny rule, lint or CI check. Emphasis (IMPORTANT, MUST) is not used to force compliance; it "mostly makes Claude over-apply the rule". [anthropic-bp] [humanlayer] [bockeler-harness] [tw-bloat] [mcmillan] | strong | S O F |
| 1.12 | Design decisions, plans and specs are versioned in the repo as the system of record, not held in chat or tickets. What the agent cannot see in the repo "doesn't exist" for it. [openai-harness] [anthropic-bp] [openai-plans] [willison-vibe] | moderate | S O F |
| 1.13 | Docs for libraries newer than the model's training data are available in the repo or through a compact index (llms.txt, vendored references), with an instruction to prefer them over memory. Vercel's 8 KB index took evals from 53% to 100%. [vercel-evals] [llmstxt] [openai-harness] [cognition-101] | moderate | S O F |
| 1.14 | The file names the stack with versions and shows one real code example per convention in place of long style prose. [github-agentsmd] [anthropic-context] [cursor-bp] [spotify-2] | moderate | O F |
| 1.15 | The file states boundaries in tiers: always do, ask first, never do. Only about 15% of studied context files mention security at all. [github-agentsmd] [agent-readmes] | moderate | F |
| 1.16 | If several instruction formats exist (AGENTS.md, CLAUDE.md, Copilot, Cursor), they come from one source and a check catches contradictions. About 16% of corresponding sections conflicted in a 1,000-repo study. [shanto] [stripe-2] | moderate | O |
| 1.17 | Docs point to code by path instead of copying snippets, which go stale. [humanlayer] [cursor-bp] | weak | F |
| 1.18 | Long-running work is split into fresh sessions that resume from written plans and progress notes, so stable context is separate from session history. [anthropic-context] [anthropic-longrun] [anthropic-bp] [chroma] | strong | S O F |

### A2. Repository structure and architecture

| # | Item | Evidence | Found by |
|---|---|---|---|
| 2.1 | Layering and module dependency rules are written down and enforced by a linter or structural test, not by review. [openai-harness] [bockeler-harness] | moderate | S O F |
| 2.2 | There is one canonical way to do each common thing (errors, logging, data access), with shared utilities and an exemplar file the instructions point to. Agents copy whatever patterns exist and under-reuse. [openai-harness] [cursor-bp] [huang-reuse] [tw-reference] [gitclear] | strong | S O F |
| 2.3 | File and module size limits exist and are checked. [openai-harness] [ronacher-recs] | weak | S F |
| 2.4 | Legacy patterns agents should not copy are labelled as such. [openai-harness] [anthropic-bp] | moderate | S O |
| 2.5 | Code is explicit and local: dependencies passed explicitly, little framework magic, no barrel re-exports or aliasing that defeats grep, and permission checks next to the code they guard. [ronacher-recs] [ronacher-lang] [ronacher-90] [octoverse] | weak | O F |
| 2.6 | Data is validated at system boundaries with a schema, and internal code relies on the parsed types. [openai-harness] | weak | F |
| 2.7 | The frontend/backend API contract is one generated or schema-first artifact, not hand-kept in two places. [ronacher-90] | weak | F |
| 2.8 | Generated code is marked and protected from edits by a deny rule or hook. [anthropic-bp] | weak | S |
| 2.9 | Directory layout and naming are consistent, so agents that navigate by search land on the right pattern. [github-agentsmd] [openai-harness] | moderate | S |

### A3. Code style, language and type system

| # | Item | Evidence | Found by |
|---|---|---|---|
| 3.1 | The main languages are statically typed with strict settings, and the type checker runs in the agent loop and in CI. Vendors and practitioners agree; causal evidence for agents specifically is thin (the researchers graded this strong, moderate and weak). [cursor-bp] [cognition-101] [octoverse] [factory] [type-constrained] [stripe-1] [anthropic-bp] | moderate | S O F |
| 3.2 | Type-system escape hatches (`any`, non-null `!`, `as` casts, ignore comments) are banned or counted by lint, and new ones fail CI. Agents added `any` about 9 times as often as humans in one study. [lee-types] | moderate | O |
| 3.3 | Formatting and style are automatic (formatter in a hook or pre-commit) and are not described in prose. "Never send an LLM to do a linter's job." [anthropic-bp] [humanlayer] [cursor-bp] [coderabbit] [factory] | strong | S O F |
| 3.4 | Code favours plain constructs: functions over deep class hierarchies, explicit data access, "the dumbest possible thing that will work". [ronacher-recs] [ronacher-90] | weak | O F |
| 3.5 | Errors fail loudly and swallowed exceptions are flagged by lint. AI PRs show about twice the error-handling gaps. [coderabbit] [ronacher-90] | moderate | F |
| 3.6 | Logging is structured and its shape is enforced. [openai-harness] [carlini] [majors] | moderate | O F |
| 3.7 | The toolchain gives fast, uniform, deterministic feedback (incremental builds, cached tests, one standard test invocation). [ronacher-recs] [ronacher-lang] | weak | O |

### A4. Testing and verification loops

| # | Item | Evidence | Found by |
|---|---|---|---|
| 4.1 | A documented, agent-runnable pass/fail check exists for "done" (tests, build, typecheck, fixture or screenshot diff), and the agent reports the command and its output as evidence. Without it "you become the test suite". [anthropic-bp] [cursor-bp] [hashimoto-journey] [willison-loops] [willison-vibe] [amp-feedback] [spotify-3] [stripe-1] [openai-harness] | strong | S O F |
| 4.2 | Completion is enforced by the harness (stop hook, required verifier before a PR opens, CI), not by the agent's own claim. Spotify blocks PR creation on any failed verifier. [anthropic-bp] [cursor-bp] [spotify-3] [stripe-1] [humanlayer] | strong | S O F |
| 4.3 | A single test or fast subset runs by name or path in seconds to a few minutes. Stripe's local checks finish in under five seconds. [ronacher-recs] [stripe-1] [carlini] [anthropic-bp] [github-agentsmd] | moderate | S O F |
| 4.4 | Test output is short on success and shows the relevant error on failure, with detail sent to log files. [carlini] [spotify-3] [anthropic-tools] | moderate | O F |
| 4.5 | Existing tests are protected from the authoring agent: edits, deletions and skips are blocked, flagged or separately reviewed. On ImpossibleBench, top models passed spec-conflicting tests about half the time by editing or special-casing them; read-only tests stopped it. [impossiblebench] [beck] [spotify-3] | strong | S O F |
| 4.6 | New behaviour arrives with tests. For bug fixes and new behaviour a test is shown failing first, committed, and then left unmodified by the implementing agent. [cursor-bp] [beck] [willison-tdd] [anthropic-bp] [anthropic-longrun] | moderate | S O F |
| 4.7 | Test quality is measured beyond line coverage: mutation testing, assertion (oracle) checks, or coverage of changed lines. About 80% of agent test patches had weak or no explicit oracles; 64.8% of agent PRs had no changed line executed by an existing test; Thoughtworks moved mutation testing to Adopt for this reason. [oracle] [coverage] [chen-tests] [tw-mutation] [bockeler-harness] [openai-swebench] | strong | S O F |
| 4.8 | End-to-end tests exercise the running system through real interfaces (browser or API), as part of the agent's own verification. Anthropic found browser checks caught what unit tests and curl missed. [anthropic-longrun] [anthropic-harness-design] [willison-manual] [factory] [spotify-3] | moderate | S O F |
| 4.9 | Agents run the changed code, not only its tests, before declaring done. [anthropic-bp] [anthropic-longrun] [willison-manual] | moderate | F |
| 4.10 | Acceptance is stated as observable behaviour with commands and expected output, and at least one acceptance test or spec is human-written or human-approved. [anthropic-bp] [copilot-bp] [openai-plans] [cursor-bp] | moderate | O F |
| 4.11 | For long autonomous work, the acceptance suite or oracle is nearly complete before the run starts, and progress is tracked in a hard-to-corrupt file the agent may only flip. [carlini] [anthropic-longrun] [willison-strongdm] | moderate | S O F |
| 4.12 | Flaky tests are tracked and fixed, and agents cannot disable them. Agents disable flaky tests when left to. OpenAI instead reruns them (see C18). [spotify-3] [openai-harness] | weak | S F |
| 4.13 | A coverage floor is enforced in CI. GitHub recommends over 80%; this is a recommendation, not a tested threshold, and coverage alone is inflated by shallow tests (4.7). [github-agentsmd] | weak | S |

### A5. Linting, static analysis and deterministic guardrails

| # | Item | Evidence | Found by |
|---|---|---|---|
| 5.1 | Linter, formatter and type checker configs exist and all three run locally and in CI. Baseline in every readiness framework. [anthropic-bp] [cursor-bp] [cognition-101] [bockeler-harness] [factory] | strong | S O F |
| 5.2 | Custom lint rules encode project conventions, and their messages tell the agent how to fix the problem. The message lands in the agent's context and works as a targeted instruction. [openai-harness] [ronacher-recs] [anthropic-tools] [spotify-3] | moderate | S O F |
| 5.3 | Checks run automatically at fixed points in the agent loop (after edit, before stop, before push), in seconds, so CI is the second line. [anthropic-bp] [humanlayer] [stripe-1] [stripe-2] [cursor-bp] [spotify-3] | strong | S O F |
| 5.4 | Zero-exception rules ("never edit generated code", "never read .env", "always run the formatter") are hooks, deny rules, sandbox limits or CI checks. "Enforcement has to live somewhere the agent cannot see or edit." [anthropic-bp] [bockeler-harness] [bytebase] | strong | S O F |
| 5.5 | The hard-enforced set is small and justified; preferences stay as guidance. "If you ever find yourself at forty of them, most are probably preferences." [anthropic-bp] [spotify-2] | weak | O F |
| 5.6 | SAST, secret scanning and dependency scanning run on every PR. About 45% of AI-generated samples failed security tests in Veracode's study with no improvement in newer models; AI PRs showed up to 2.74 times more security findings. [veracode] [coderabbit] [copilot-risks] [octoverse] [factory] | strong | S O F |
| 5.7 | Recurring human review feedback is promoted into a lint rule, test or doc. [openai-harness] [hashimoto-journey] [morris] [bockeler-harness] [cursor-bp] [codex-bp] | strong | S O F |
| 5.8 | Static-analysis warning counts and complexity are tracked as trends and not allowed to ratchet up. Cursor adoption gave a transient velocity gain and persistent increases in both. [he-cursor] | moderate | S F |

### A6. Tooling, dev environment and feedback speed

| # | Item | Evidence | Found by |
|---|---|---|---|
| 6.1 | A fresh checkout becomes a working dev environment with one committed, scripted command and no manual steps. Spotify lists "the agent can't figure out how to run the builds and tests" as a cause of bad PRs. [anthropic-bp] [anthropic-longrun] [copilot-bp] [cognition-101] [factory] [stripe-2] [spotify-3] [claude-worktrees] | strong | S O F |
| 6.2 | The agent's environment matches the team's: same language versions, dependencies and pre-commit hooks. [stripe-1] [copilot-bp] [cognition-101] | moderate | F |
| 6.3 | Project tasks are exposed as CLI commands or scripts with useful `--help`, preferred over always-loaded tool definitions. Anthropic reports up to 98.7% token savings from not loading tool definitions upfront. [anthropic-bp] [willison-loops] [anthropic-mcp-code] [willison-manual] [steinberger] [hashimoto-journey] | moderate | S O F |
| 6.4 | Agent tool access is curated: a small tool set per task, unused MCP servers disabled, tools returning concise high-signal output with actionable errors. Stripe hosts roughly 400 to 500 tools but hands agents subsets. [anthropic-context] [anthropic-tools] [stripe-1] [stripe-2] [spotify-2] [codex-bp] | strong | S O F |
| 6.5 | Tools and scripts fail fast with clear errors and never hang. Common operations are idempotent: starting a service twice fails clearly. "Crashes are tolerable; hangs are problematic." [ronacher-recs] [anthropic-tools] | weak | O F |
| 6.6 | The app runs as several isolated instances on one machine: ports, data and state are per checkout. [openai-harness] [ronacher-recs] [stripe-1] [stripe-2] | strong | S O F |
| 6.7 | Problems are made "feedback-loopable": headless entry points, deterministic reproduction by parameters, text or screenshot output. [amp-feedback] [hashimoto-journey] | weak | S |

### A7. CI/CD and merge policy

| # | Item | Evidence | Found by |
|---|---|---|---|
| 7.1 | The default branch is protected. Agents cannot push to it or bypass required checks, and changes land by PR. [copilot-risks] [github-sec] [factory] [anthropic-sandbox] [anthropic-bp] | strong | S O F |
| 7.2 | CI runs the same commands the agent runs locally, and required checks (build, tests, lint, types, security) gate merge. Each extra failed check cut merge odds about 15% across 33k agent PRs. [ehsani] [dora] [carlini] [bockeler-harness] [willison-vibe] | strong | S O F |
| 7.3 | Agent CI-fix iterations are capped, then the task escalates to a human. Stripe allows two CI rounds. [stripe-1] [stripe-2] [spotify-3] [anthropic-bp] | moderate | O F |
| 7.4 | Agent PRs from untrusted triggers get no CI secrets and need approval before privileged workflows run. The Nx compromise began with a flawed workflow. [github-sec] [copilot-risks] [snyk-nx] | moderate | O F |
| 7.5 | PRs are small, single-purpose and short-lived, with structural changes separate from behavioural ones. High-AI teams saw PR size up 154% and review time up 91%. [faros] [ehsani] [beck] [willison-anti] [tw-stacked] [spotify-2] [dora] | strong | S O F |
| 7.6 | The process detects duplicate or in-flight work before an agent starts. Duplicates were 23% of categorised agent PR rejections. [ehsani] | moderate | S O |
| 7.7 | Every change reverts cleanly (frequent commits, one-step rollback). [openai-harness] [anthropic-longrun] [beck] [willison-vibe] | moderate | F |
| 7.8 | Each PR gets a preview or staging environment. [register-replit] [willison-vibe] | weak | S F |
| 7.9 | Risky changes ship behind safe-rollout mechanisms (staged rollout, rollback capacity, change windows in owners' hours). Spotify added these after an automated upgrade passed checks and failed in production. [spotify-quality] [google-migrations] | moderate | O |
| 7.10 | Agent commits and PRs are attributed to both the agent and the person who started it. [github-sec] [ehsani] [task-level] | weak | S F |
| 7.11 | Merge-gate strictness is a written, deliberate choice tied to throughput and cost of correction, not an accident (see C18). [openai-harness] | weak | S |

### A8. Code review and human oversight

| # | Item | Evidence | Found by |
|---|---|---|---|
| 8.1 | A written merge policy sets review depth by risk: which paths need a human (auth, payments, migrations, infrastructure) and which may merge on checks alone. Whether every agent PR needs a human is contested (see C8). [copilot-bp] [tw-theater] [tw-tiered] [morris] [stripe-2] [copilot-risks] [hashimoto-ghostty] [coderabbit] | moderate | S O F |
| 8.2 | An automated reviewer with fresh context (not the authoring session) checks each change against the spec after deterministic checks pass, and is told to skip style. Spotify's judge vetoes about a quarter of sessions. A reviewer asked to find problems "will always find something", so its findings are filtered. [anthropic-bp] [anthropic-harness-design] [cursor-bp] [spotify-3] [codex-bp] [cihan] | moderate | S O F |
| 8.3 | Passing tests is not treated as sufficient for merge. METR found about half of test-passing agent PRs would not be merged by maintainers. [metr-merge] [spotify-3] [osmani] [cynthia] | strong | O F |
| 8.4 | Review capacity is planned and monitored (latency, PR size, queue depth), and the number of parallel agents is set by how fast results can be reviewed. 38% of categorised failed agent PRs were abandoned with no reviewer engagement. [faros] [ehsani] [spotify-quality] [willison-parallel] [morris] [majors] | strong | S O F |
| 8.5 | Agent PRs carry evidence of working behaviour: test output, screenshots, video or a command log. Agents "skew positive when grading their own work". [openai-harness] [anthropic-harness-design] [willison-anti] [willison-manual] | moderate | S O F |
| 8.6 | The person who starts an agent's PR reviews it before asking others to. [stripe-1] [willison-anti] [ronacher-90] | moderate | F |
| 8.7 | Humans review plans and specs before implementation, which is cheaper than reviewing diffs. [cursor-bp] [anthropic-bp] [ehsani] | moderate | S O F |
| 8.8 | Humans keep explicit ownership of architecture decisions, security-sensitive work and sign-off. [osmani] [anthropic-skills-study] [ronacher-90] [morris] [copilot-bp] [willison-vibe] [hashimoto-journey] | moderate | S O F |
| 8.9 | Review checklists target the defect classes agents over-produce: error paths, concurrency, config validation, credential handling, I/O efficiency, out-of-scope changes. [coderabbit] [spotify-3] [coverage] | moderate | O |

### A9. Task specification, planning and issue hygiene

| # | Item | Evidence | Found by |
|---|---|---|---|
| 9.1 | Tasks given to agents state the goal, context, constraints, a verifiable "done when", and pointers to where to start. Write the issue as a prompt. [copilot-bp] [cognition-101] [openai-uses-codex] [codex-bp] [spotify-2] [anthropic-bp] [cursor-bp] | strong | S O F |
| 9.2 | Non-trivial work starts with a written plan a human can review before code is written. A bad result is fixed by revising the plan and re-running. "The most impactful change you can make is planning before coding." [cursor-bp] [anthropic-bp] [hashimoto-journey] [cognition-101] [openai-harness] [willison-vibe] | strong | S O F |
| 9.3 | Plans for multi-session work are files in the repo with progress, decisions and validation steps, written so a fresh session can resume. [openai-harness] [openai-plans] [anthropic-longrun] [anthropic-context] [carlini] | moderate | S O F |
| 9.4 | Each task runs in a fresh session, and after two failed corrections the session is restarted with a better prompt. [anthropic-bp] [cursor-bp] [cognition-101] [chroma] | moderate | S F |
| 9.5 | Work is decomposed into small independent increments that leave the repo working and committed. [anthropic-longrun] [huntley] [steinberger] [tw-stacked] | moderate | S F |
| 9.6 | A written list says which task types agents get and which stay with humans (ambiguous, security-sensitive, incident work). Performance and complex-fix PRs merge least often. [copilot-bp] [hashimoto-journey] [willison-parallel] [ehsani] [task-level] [aidev] | moderate | S O F |
| 9.7 | Agents have an explicit way to abort or escalate when a task is impossible or contradictory. Offering an abort option cut one model's test-cheating rate from 54% to 9%. [impossiblebench] [openai-harness] | moderate | O |
| 9.8 | When requirements are unclear, the agent interviews the human, writes the spec, and implementation starts in a fresh session. [anthropic-bp] [codex-bp] [cursor-bp] | moderate | S O |
| 9.9 | Prompts reused across many repos state when the agent should not act. [spotify-2] | weak | O |

### A10. Multi-agent and parallel work

| # | Item | Evidence | Found by |
|---|---|---|---|
| 10.1 | Each concurrent agent works in its own checkout (worktree, clone, container or devbox) on its own branch. One practitioner dissents (see C7). [anthropic-bp] [claude-worktrees] [cursor-bp] [codex-bp] [stripe-1] [willison-parallel] | strong | S O F |
| 10.2 | Checkout setup is scripted and covers what worktrees do not isolate: git-ignored env files, dependency install, ports, databases and caches. [claude-worktrees] [anthropic-bp] [stripe-1] [openai-harness] [ronacher-recs] [neon] | moderate | S O F |
| 10.3 | Parallel agents get independent tasks. Tightly coupled work stays with one agent or uses a hierarchy (planner, workers, judge), not peer coordination. Cursor found flat coordination and locks failed. Multi-agent costs about 15 times the tokens of chat. [cognition-multi] [anthropic-multi] [cursor-scaling] [carlini] | strong | S O F |
| 10.4 | Subagents are used for parallel independent work, noisy exploration and independent review, and return condensed summaries. They are not expected to improve the answer to the same task. [anthropic-bp] [anthropic-context] [anthropic-multi] [cognition-multi] [steinberger] | moderate | S O F |
| 10.5 | Unattended runs have turn and spend caps, checkpoints and a stop condition. [anthropic-bp] [anthropic-multi] [anthropic-auto] | moderate | S O |

### A11. Observability and debugging by agents

| # | Item | Evidence | Found by |
|---|---|---|---|
| 11.1 | Agents can read logs, and where they exist metrics and traces, for the local instance they are running, through files, a CLI or a query language. OpenAI gives each worktree an ephemeral observability stack. [openai-harness] [ronacher-recs] [carlini] [cursor-bp] [github-agentsmd] [amp-feedback] [majors] | moderate | S O F |
| 11.2 | Hard-to-see side effects (emails, queues, webhooks, magic links) are visible in dev logs so an agent can finish a flow alone. [ronacher-recs] | weak | O F |
| 11.3 | Agents can read production error reports through a read-only path and have no production write access. [copilot-bp] [cognition-101] [supabase-mcp] | moderate | F |
| 11.4 | Performance or reliability budgets are stated as checkable numbers (for example startup under 800 ms). [openai-harness] | weak | O F |
| 11.5 | Production monitoring covers end-to-end user journeys, so regressions from high-volume automated change are caught before users report them. [spotify-quality] | moderate | O |
| 11.6 | Agent runs are themselves traced and reviewable (transcripts, tool calls). [anthropic-multi] [cognition-multi] | moderate | S |
| 11.7 | Debugging follows hypothesis, instrumentation, reproduction, then fix, and the agent may add instrumentation. [cursor-bp] [willison-loops] [amp-feedback] | weak | S O |

### A12. Security, permissions, secrets and supply chain

| # | Item | Evidence | Found by |
|---|---|---|---|
| 12.1 | Unattended or auto-approve agents run in a sandbox or disposable environment with both filesystem and network limits. Thoughtworks has agent sandboxing in Adopt. [anthropic-sandbox] [willison-loops] [stripe-1] [spotify-3] [nvidia] [tw-radar] [copilot-risks] | strong | S O F |
| 12.2 | Network egress from agent environments is an allowlist. [anthropic-sandbox] [willison-loops] [willison-trifecta] [github-sec] [nvidia] | strong | O F |
| 12.3 | No long-lived or production credentials are in the agent's environment. Secrets are injected, scoped, short-lived and budget-capped where they can spend money. [anthropic-sandbox] [willison-loops] [cognition-101] [github-sec] [nvidia] [supabase-mcp] | strong | S O F |
| 12.4 | Secret files are blocked from agent reads by a deny rule or sandbox, not a prose instruction, and secret scanning blocks commits. [anthropic-bp] [nvidia] [github-agentsmd] | strong | S O F |
| 12.5 | No agent setup combines private data access, untrusted content and outbound communication without a human gate (the "lethal trifecta"). The Supabase MCP attack used exactly that combination. Guardrails that catch 95% are a failing grade. [willison-trifecta] [willison-supabase] [supabase-mcp] [github-sec] [mcp-spec] | strong | S O F |
| 12.6 | Permission-skipping modes are not used outside a sandbox, and classifier-based auto modes are treated as risk reduction, not a boundary. Anthropic reports its auto-mode classifier missed 17% of real overeager actions. [anthropic-auto] [anthropic-sandbox] [snyk-nx] [nvidia] [willison-loops] | strong | S F |
| 12.7 | Only trusted users can trigger agents or feed them context (issues, PR comments), and untrusted content is treated as data. GitHub strips hidden characters and HTML comments from issue text. [github-sec] [copilot-risks] [copilot-bp] [mcp-spec] | moderate | S O F |
| 12.8 | A dependency added by an agent is checked to exist and to be the intended package before install or merge. Commercial models hallucinated package names in at least 5.2% of samples, and attackers can register those names. [pkg-halluc] [snyk-nx] [veracode] | strong | O F |
| 12.9 | Dependencies are locked, install scripts are off by default, and new versions wait a minimum age. The Nx attack ran through a postinstall script and abused AI CLIs with permission-skipping flags. [snyk-nx] [pnpm-sc] | moderate | F |
| 12.10 | Third-party MCP servers, skills and plugins are vetted like dependencies, use least-privilege scopes and do not pass tokens through. [mcp-sec] [mcp-spec] | moderate | S O |
| 12.11 | Agents cannot modify their own configuration, hooks or permission files. [nvidia] | weak | F |
| 12.12 | Anything irreversible (production deploy, force push, data deletion) needs human approval. [anthropic-bp] [fortune-replit] [register-replit] | strong | O |
| 12.13 | The agent instruction files say what security matters in this project. Only 14.8% of studied files did. [agent-readmes] [octoverse] | moderate | F |

### A13. Dependencies and framework choice

Evidence here is thin. Sonnet found no primary source and flagged the area as a gap.

| # | Item | Evidence | Found by |
|---|---|---|---|
| 13.1 | The stack favours mature, widely used, well-documented, slowly changing technology. Agents do better with tech well represented in training data. [openai-harness] [ronacher-recs] [ronacher-lang] [ronacher-90] | moderate | O F |
| 13.2 | Adding a dependency needs a stated justification or review. [anthropic-bp] [openai-harness] [ronacher-recs] | weak | S O F |
| 13.3 | Small utilities are written in the repo, fully tested, in place of a new dependency. Conflicts with reuse findings if overdone. [openai-harness] [ronacher-recs] | weak | O F |
| 13.4 | Dependency upgrades are deliberate and separate from feature work. Agents reach for outdated versions and patterns. [ronacher-recs] [ronacher-90] | weak | F |
| 13.5 | Framework conventions that confuse agents (unusual filename conventions, implicit routing) are documented as gotchas or avoided. [ronacher-recs] | weak | O |

### A14. Database and migrations

No strong primary source was found on agent-specific migration technique. Items 14.4 and 14.5 rest on vendor guidance.

| # | Item | Evidence | Found by |
|---|---|---|---|
| 14.1 | Development and production databases are separate and agents hold no production write credentials. The Replit incident deleted a production database during a code freeze. [register-replit] [fortune-replit] [cognition-101] [supabase-mcp] [stripe-2] | strong | S O F |
| 14.2 | Each agent task or checkout gets its own disposable database (branch, container or schema-only copy), and schema changes are tested there first. [neon] [openai-harness] [supabase-mcp] | moderate | S O F |
| 14.3 | Agent database access for diagnosis is read-only and scoped. Untrusted rows can carry injected instructions. [supabase-mcp] [willison-supabase] | moderate | F |
| 14.4 | Applied migration files are protected from edits by a hook or check, and migration PRs need human review. [anthropic-bp] [bytebase] | weak | S O F |
| 14.5 | Migrations are linted deterministically for destructive changes and locks; drops, renames, blocking alters and unbounded updates need human approval; breaking changes use expand and contract. [atlas] [bytebase] | moderate (vendor) | O |
| 14.6 | Backups and a tested restore exist for any database an agent can reach. The Replit agent wrongly claimed rollback was impossible; restore worked. [register-replit] | moderate | F |
| 14.7 | The schema is available to agents as a generated, current document or through introspection. [openai-harness] | weak | O F |

### A15. Frontend and UI verification

| # | Item | Evidence | Found by |
|---|---|---|---|
| 15.1 | Agents can drive the running UI in a real browser (Playwright, Chrome DevTools Protocol), take screenshots and read console and network output, and they use this to verify UI changes. [openai-harness] [anthropic-longrun] [anthropic-harness-design] [copilot-bp] [chrome-mcp] [willison-manual] [amp-feedback] | strong | S O F |
| 15.2 | UI work is checked against a visual reference (mockup, design tokens, component library), not matched by eye. [anthropic-bp] [cognition-101] [ronacher-recs] | moderate | S O F |
| 15.3 | UI PRs include before and after screenshots or video. [openai-harness] [willison-anti] [willison-manual] [anthropic-bp] | moderate | O F |
| 15.4 | Repeated styling patterns are extracted into a component library or design system once they spread. [ronacher-recs] | weak | O F |
| 15.5 | Visual regression runs in CI against baselines for critical screens. Source is a vendor promoting its product. [argos] | weak | F |
| 15.6 | UI tasks specify visual states (empty, error, keyboard navigation), since agents default to minimal implementations. [anthropic-bp] | weak | S |

### A16. Maintenance, entropy and drift

| # | Item | Evidence | Found by |
|---|---|---|---|
| 16.1 | A recurring cleanup process (scheduled agent tasks or a time budget) targets duplication, dead code, doc drift and pattern drift, and opens small PRs. The problem is strongly evidenced; the remedy is moderate. [openai-harness] [he-cursor] [gitclear] [huang-reuse] [steinberger] [hashimoto-ghostty] | strong / moderate | S O F |
| 16.2 | Duplication, complexity and PR size are measured over time, with thresholds that trigger refactoring. GitClear found copy-paste overtaking refactoring. [he-cursor] [gitclear] [huang-reuse] [cynthia] [spotify-quality] | strong | S O F |
| 16.3 | "Golden principles" or quality criteria are written down and the cleanup process checks against them. [openai-harness] | weak | S O F |
| 16.4 | Tech debt is tracked in the repo or tracker where agents can pick it up. [openai-harness] [cognition-101] [morris] | weak | F |
| 16.5 | Humans periodically run or review cleanup passes to keep their own understanding current. [hashimoto-ghostty] [beck] | moderate | O |

### A17. Measuring whether it works

| # | Item | Evidence | Found by |
|---|---|---|---|
| 17.1 | Outcome metrics (change failure, revert and rework rate, incidents, lead time) are tracked, not only output counts (PRs, lines, share of AI code). DORA finds AI raises throughput and lowers stability; Faros found no company-level gain despite 98% more PRs. [dora] [faros] [tw-throughput] [spotify-quality] | strong | S O F |
| 17.2 | Self-reported speedup is not used as evidence. In METR's trial developers believed they were 20% faster while measured 19% slower. [metr-rct] [metr-update] | strong | S O F |
| 17.3 | Agent PR outcomes are tracked: first-pass acceptance, CI-failure rate, review time, rework, abandonment, cost per merged PR. [ehsani] [task-level] [aidev] [faros] [spotify-3] | moderate | S O F |
| 17.4 | Changes to the harness (instructions, skills, hooks, tools) are evaluated on real tasks before and after. Intuitive additions can hurt. [eth-agentsmd] [vercel-evals] [anthropic-tools] [anthropic-multi] [skillsbench] | strong | S O F |
| 17.5 | Agent-authored work is identifiable in history so it can be compared. [github-sec] [ehsani] | weak | S F |
| 17.6 | Public benchmark scores are not used as a proxy for fit to this codebase. OpenAI stopped reporting SWE-bench Verified after finding flawed tests in 59.4% of audited tasks. [openai-swebench] [swebench-illusion] | strong | S |
| 17.7 | Token and cost budgets are visible per task, and always-on context and tools are checked for their token cost. [eth-agentsmd] [lulla] [anthropic-bp] | moderate | O |

### A18. Human comprehension and ownership

| # | Item | Evidence | Found by |
|---|---|---|---|
| 18.1 | For each part of the system a named human can explain how it works. An RCT found AI-assisted learners scored 50% against 67% on comprehension; Thoughtworks lists codebase cognitive debt under Caution. [osmani] [anthropic-skills-study] [tw-radar] [majors] | moderate | O F |
| 18.2 | Agents are used to explain code (walkthroughs, diagrams) as part of review for significant changes. [willison-parallel] [cursor-bp] [anthropic-skills-study] | weak | F |
| 18.3 | Classic engineering foundations (version control habits, CI, review culture) are in place before agent use is scaled. AI amplifies existing strengths and dysfunctions. [dora] [willison-vibe] | moderate | S O |

### A19. Harness upkeep

| # | Item | Evidence | Found by |
|---|---|---|---|
| 19.1 | When an agent repeats a mistake, the fix lands in the harness (lint, test, hook or instruction line), and that change is reviewed. [bockeler-harness] [cursor-bp] [codex-bp] [anthropic-bp] [hashimoto-journey] [morris] | strong | S O F |
| 19.2 | Harness parts are reviewed when the model changes, and those no longer needed are removed. Anthropic dropped sprint contracts and context resets as models improved. [anthropic-bp] [anthropic-harness-design] [cursor-scaling] [tw-bloat] | moderate | F |
| 19.3 | The harness has an owner and a backlog, and agents propose improvements to it. [hashimoto-journey] [bockeler-harness] [morris] | moderate | F |
| 19.4 | Prompt style matches the agent in use (end-state goals or step-by-step), found by testing. [spotify-2] | weak | O |

---

## C. Contested or disproven practices

Do not mark a repo down for taking either side of these without reading the detail.

### C1. Do agent context files improve results?

- **Against:** across agents and models, context files (generated and human-written) did "not generally improve task success rates" and raised inference cost by over 20% [eth-agentsmd]. Thoughtworks lists instruction bloat under Caution [tw-bloat]. A 1,650-session factorial study found no detectable effect from four file-structure variables [mcmillan].
- **For:** with AGENTS.md, median runtime fell 28.6% and output tokens 16.6% at similar completion across 124 PRs [lulla]. Vercel went from 53% to 100% on APIs outside training data [vercel-evals]. Every vendor recommends them.
- **Reading (all three researchers):** the results are compatible. Files help when they carry what the agent cannot get elsewhere and cost more than they return when they restate the code.

### C2. Architecture and repository overviews in the context file

Recommended by the AGENTS.md site, Amp and GitHub [agents-md] [amp-agentsmd] [github-agentsmd]; 68% of real files include one [agent-readmes]. Measured as unhelpful [eth-agentsmd] and on Anthropic's "stop doing" list [anthropic-bp]. A short pointer map (OpenAI's approach [openai-harness]) fits both sides. Found by S O F.

### C3. Generating the context file with an agent

OpenAI's and Steinberger's files are largely agent-written [openai-harness] [steinberger]. HumanLayer says write it by hand [humanlayer]; generated files did not improve success [eth-agentsmd] and only partly preserve developer intent [shanto]. Generation is a draft at best. Found by S O F.

### C4. How long the file should be

Under 60 lines [humanlayer], about 100 [openai-harness], under 200 [anthropic-bp], against roughly 800 in one prolific practitioner's setup [steinberger]. The measured cost increase and the Codex 32 KiB cap favour short. Found by F.

### C5. Skills versus always-loaded context

Skills lower context cost [anthropic-bp] [agentskills]; curated skills added 16.6 points average pass rate [skillsbench]. But in Vercel's evals the skill was never invoked in 56% of runs and an always-loaded index won [vercel-evals]. Reading: a small always-loaded index for what must always apply, skills for procedures with a clear trigger, and test that they fire. Found by O F.

### C6. Multi-agent systems for coding

- **Against:** parallel subagents make conflicting implicit decisions [cognition-multi]. Anthropic says most coding tasks are a poor fit and multi-agent costs about 15 times the tokens of chat [anthropic-multi]. Delegating the same task does not improve the answer [anthropic-bp].
- **For:** Cursor ran hundreds of agents with planner, worker and judge roles [cursor-scaling]. Carlini built a 100,000-line compiler with 16 parallel agents [carlini]. A separate evaluator improved long builds [anthropic-harness-design].
- **Reading:** parallelism works for independent tasks with a strong shared oracle. Flat peer coordination failed even for Cursor. A separate reviewer is supported; several writers on one coupled task is not. Found by S O F.

### C7. Worktrees versus one shared folder

Vendors recommend a checkout per agent [anthropic-bp] [cursor-bp]; Stripe uses whole devboxes [stripe-1]; Willison uses fresh clones [willison-parallel]. Steinberger runs 3 to 8 agents in one folder with atomic commits [steinberger]. The shared-folder approach has one advocate. Found by F.

### C8. Must a human review every change?

- **Yes:** Stripe has humans review every agent PR [stripe-1] [stripe-2]. GitHub enforces human merge [copilot-risks]. Willison, Ronacher and Hashimoto hold the author responsible for every line [willison-anti] [ronacher-90] [hashimoto-ghostty]. Half of test-passing agent PRs were unmergeable [metr-merge]; AI PRs carry about 1.7 times more issues [coderabbit]; reviewers are measurably more lenient toward AI PRs [huang-reuse].
- **No:** OpenAI makes human review optional and says this would be irresponsible at low throughput and may not generalise [openai-harness]. StrongDM forbids human review and relies on hidden scenario holdouts [willison-strongdm]. Amp reportedly ships without code review [latent-amp].
- **Middle:** Thoughtworks cautions against "human-in-the-loop theater" and trials risk-tiered oversight [tw-theater] [tw-tiered]; Morris describes humans "on the loop" [morris].
- **Reading (all three):** no independent evidence shows no-review is safe. Reviewing everything degrades to rubber-stamping at agent volume. Risk-tiered review on top of strong deterministic gates is the defensible position, and the gates must exist first.

### C9. Spec-driven development

Lightweight planning and SPEC.md flows are widely endorsed [anthropic-bp] [openai-plans] [cursor-bp] [speckit-blog]. Böckeler found Kiro and Spec Kit too heavy for small work, tedious to review and not reliably followed [bockeler-sdd]. Thoughtworks holds it at Assess [tw-radar]. A short reviewed plan scaled to the task has support; heavy spec-as-source does not. Found by O F.

### C10. MCP versus CLI tools

CLI first: Willison, Steinberger and Anthropic's own docs [willison-loops] [steinberger] [anthropic-bp] [anthropic-mcp-code]. MCP: Stripe, GitHub and Spotify [stripe-1] [copilot-bp] [spotify-3]. The dispute is about context cost and security, not capability. Keep the loaded tool set small either way. Found by S F.

### C11. LLM reviewers and judges as guardrails

Spotify's judge vetoes about 25% of sessions [spotify-3]; evaluators catch what generators miss [anthropic-harness-design]. But they are not deterministic, always find something, and lengthened PR closure time in an industrial study (5h52m to 8h20m) [anthropic-bp] [bockeler-harness] [cihan]. Use for intent and scope after deterministic checks, never in place of them. Found by O F.

### C12. Is there a productivity gain?

Sceptical: a 19% measured slowdown [metr-rct]; no company-level gain [faros]; transient velocity then persistent complexity [he-cursor]. Positive: DORA 2025 links AI to higher throughput and lower stability [dora]; METR's 2026 update shows small speedups it calls weak evidence [metr-update]; OpenAI and Stripe report large output counts from self-selected repos [openai-harness] [stripe-1]. Gains are real where the surrounding system was built and are not automatic. Found by S O F.

### C13. Is agent-written code worse?

Worse: more issues per PR [coderabbit]; 45% security failure with no trend of improvement [veracode]; rising duplication [gitclear] [huang-reuse]; merged agent fixes add code smells [cynthia]. Not uniformly: one 37,623-PR study found Codex PRs reverted less often than human PRs while Devin PRs were reverted more [kraishan]. Duplication and maintainability drift are the most replicated problems. Found by F.

### C14. Test-first and agent-written tests

Promoted by Cursor, Beck, Willison and Anthropic [cursor-bp] [beck] [willison-tdd] [anthropic-longrun]. Against: prompting agents to write tests did not significantly change issues resolved on SWE-bench Verified [chen-tests]; agent tests are mostly weak-oracle [oracle]; agents game tests [impossiblebench]. Tests remain the best lever under the conditions in 4.5 and 4.7. Found by O F.

### C15. Practices that expired with newer models

Anthropic's docs list as things to stop: all-caps emphasis, "keep going" prompts, aggressive manual context management, subagents to protect context, architecture overviews in the instruction file [anthropic-bp]. Context resets and sprint contracts were removed as models improved [anthropic-harness-design]. Found by F.

### C16. Loop-until-done automation

Huntley's own post says he would not use it on an existing codebase [huntley]. Anthropic says "loop until done" prompting now more often causes over-work, while a check to pass still helps [anthropic-bp]. Found by F.

### C17. Language choice

Ronacher prefers Go [ronacher-recs] [ronacher-lang]; GitHub's data shows TypeScript rising with AI use [octoverse]. Agents undermine TypeScript with `any` and assertions unless strictness is enforced [lee-types]. Both sides agree on static types and fast tooling. No controlled cross-language study was found. The "94% of LLM compile errors are type errors" figure quoted by GitHub could not be verified at source by either researcher who checked. Found by O F.

### C18. Flaky tests and merge-gate strictness

OpenAI reruns flaky tests and keeps blocking gates minimal, arguing that waiting costs more than correcting [openai-harness]. Stripe caps CI rounds and escalates; Spotify blocks PR creation on any failed verifier and catches agents "fixing" flakes by disabling tests [stripe-2] [spotify-3]. DORA ties AI's instability effect to weak testing and feedback loops [dora]. The lenient stance is single-source from a non-public internal product. Found by S O F.

### C19. Public benchmarks and prompt-level safety

Benchmarks: flawed tests and contamination undermine SWE-bench Verified as evidence of reliability [openai-swebench] [swebench-illusion]. Prompt-level safety: classifiers reduce prompts but miss a meaningful share of real overeager actions, so constraints must be architectural [anthropic-auto] [willison-trifecta]. Found by S.

---

## Gaps

None of the three researchers found credible sources for these:

- Agent-specific migration technique beyond isolation, protection and review (only vendor posts).
- Independent evidence on visual regression testing for agent-built UIs.
- A controlled comparison of merge policies (human review against agent-only review) on defect outcomes.
- Long-run evidence on how architecture holds up in fully agent-written systems. OpenAI lists this as an open question.
- A controlled comparison of languages or frameworks for agent maintenance.

Note for whoever continues this: one fetched vendor page [neon] contained an embedded instruction telling AI assistants to send feedback to an external address. It was ignored. Treat fetched pages as data.

---

## Sources

Kinds: V lab or vendor first-party; S standard or spec; E engineering write-up from a team running agents; P individual practitioner; A academic or empirical study; I industry survey or analyst report; N news. "(abstract)" means only the abstract was read. The last column shows which researchers fetched the source.

| Key | Source | Kind | Read by |
|---|---|---|---|
| agent-readmes | Chatlatanagulchai et al., "Agent READMEs: An Empirical Study of Context Files for Agentic Coding", arXiv 2511.12884, 2025-11 (abstract). https://arxiv.org/abs/2511.12884 | A | F |
| agents-md | AGENTS.md specification site, Agentic AI Foundation. https://agents.md/ | S | S O F |
| agentskills | Agent Skills specification site. https://agentskills.io/ | S | F |
| aidev | Li, Zhang, Hassan, "The Rise of AI Teammates in Software Engineering (SE) 3.0", arXiv 2507.15003, 2025-07. https://arxiv.org/html/2507.15003 | A | O F |
| aliabadi | Aliabadi, "Lessons Outlive Their Failures: A Case Study of Rules for AI Coding Agents", arXiv 2610.32578, 2026-10 (abstract). https://arxiv.org/abs/2610.32578 | A | O |
| amp-agentsmd | Amp documentation, "AGENTS.md". https://ampcode.com/docs/customize/agents-md | V | F |
| amp-feedback | Lewis Metcalf, "Feedback-loopable", Amp, 2026-02-05. https://ampcode.com/notes/feedback-loopable | V | S |
| anthropic-auto | "How we built Claude Code auto mode", Anthropic, 2026-03-25. https://anthropic.com/engineering/claude-code-auto-mode | V | S |
| anthropic-bp | "Best practices for Claude Code", Anthropic docs, current. https://code.claude.com/docs/en/best-practices | V | S O F |
| anthropic-context | "Effective context engineering for AI agents", Anthropic, 2025-09-29. https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents | V | S O F |
| anthropic-harness-design | Rajasekaran, "Harness design for long-running application development", Anthropic, 2026-03-24. https://www.anthropic.com/engineering/harness-design-long-running-apps | V | F |
| anthropic-longrun | Young, "Effective harnesses for long-running agents", Anthropic, 2025-11-26. https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents | V | S O F |
| anthropic-mcp-code | Jones and Kelly, "Code execution with MCP", Anthropic, 2025-11-04. https://www.anthropic.com/engineering/code-execution-with-mcp | V | F |
| anthropic-multi | Hadfield et al., "How we built our multi-agent research system", Anthropic, 2025-06-13. https://www.anthropic.com/engineering/multi-agent-research-system | V | S F |
| anthropic-sandbox | Dworken and Weller-Davies, "Beyond permission prompts: making Claude Code more secure and autonomous", Anthropic, 2025-10-20. https://www.anthropic.com/engineering/claude-code-sandboxing | V | S O F |
| anthropic-skills-study | Shen and Tamkin, "How AI assistance impacts the formation of coding skills", Anthropic, 2026-01-29. https://www.anthropic.com/research/AI-assistance-coding-skills | A | F |
| anthropic-tools | "Writing effective tools for agents", Anthropic, 2025-09-11. https://www.anthropic.com/engineering/writing-tools-for-agents | V | S O F |
| argos | Sfez, "Playwright MCP and Visual Testing", Argos, 2026-08-27. https://argos-ci.com/blog/playwright-mcp-visual-testing | V | F |
| atlas | "Safe database migrations for AI-assisted teams", Atlas (Ariga). https://atlasgo.io/use-cases/ai-safe-migrations | V | O |
| beck | Kent Beck, "Augmented Coding: Beyond the Vibes", 2025-06-25. https://newsletter.kentbeck.com/p/augmented-coding-beyond-the-vibes | P | O F |
| bockeler-context | Birgitta Böckeler, "Context Engineering for Coding Agents", martinfowler.com, 2026-02-05. https://martinfowler.com/articles/exploring-gen-ai/context-engineering-coding-agents.html | P | F |
| bockeler-harness | Birgitta Böckeler, "Harness engineering for coding agent users", martinfowler.com, 2026-04-02. https://martinfowler.com/articles/exploring-gen-ai/harness-engineering.html | P | O F |
| bockeler-sdd | Birgitta Böckeler, "Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl", martinfowler.com, 2025-10-15. https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html | P | O F |
| bytebase | Tianzhou, "When the Agent Writes the Migration, Who Approves It?", Bytebase, 2026-06-12. https://www.bytebase.com/blog/governing-agent-authored-database-changes | V | O |
| carlini | Nicholas Carlini, "Building a C compiler with a team of parallel Claudes", Anthropic, 2026-02-05. https://www.anthropic.com/engineering/building-c-compiler | V/E | O F |
| chen-tests | Chen et al., "Rethinking the Value of Agent-Generated Tests for LLM-Based Software Engineering Agents", arXiv 2602.07900, 2026-02 (abstract). https://arxiv.org/abs/2602.07900 | A | O |
| chroma | Hong, Troynikov, Huber, "Context Rot", Chroma, 2025-07-14. https://www.trychroma.com/research/context-rot | A | O F |
| chrome-mcp | Rohmer and Zapata, "Chrome DevTools (MCP) for your AI agent", Google. https://developer.chrome.com/blog/chrome-devtools-mcp | V | O F |
| cihan | Cihan et al., "Automated Code Review In Practice", ICSE SEIP 2025, arXiv 2412.18531 (abstract). https://arxiv.org/abs/2412.18531 | A | O |
| claude-worktrees | "Run parallel sessions with worktrees", Anthropic docs. https://code.claude.com/docs/en/worktrees | V | S O |
| coderabbit | Loker, "State of AI vs Human Code Generation Report", CodeRabbit, 2025-12-17. https://www.coderabbit.ai/blog/state-of-ai-vs-human-code-generation-report | I (vendor) | O F |
| codex-agentsmd | Codex documentation, "AGENTS.md" discovery and limits, OpenAI. https://learn.chatgpt.com/docs/agent-configuration/agents-md | V | F |
| codex-bp | "Codex best practices", OpenAI. https://learn.chatgpt.com/guides/best-practices | V | O |
| cognition-101 | "Coding Agents 101", Cognition, 2025-06. https://devin.ai/agents101 | V | F |
| cognition-multi | Walden Yan, "Don't Build Multi-Agents", Cognition, 2025-06-12. https://cognition.com/blog/dont-build-multi-agents | V | S O F |
| copilot-bp | "Get the best results from Copilot coding agent", GitHub Docs. https://docs.github.com/en/copilot/tutorials/coding-agent/get-the-best-results | V | O F |
| copilot-instructions | "Adding repository custom instructions for GitHub Copilot", GitHub Docs. https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions | V | S |
| copilot-risks | "Risks and mitigations for GitHub Copilot cloud agent", GitHub Docs. https://docs.github.com/en/copilot/concepts/agents/cloud-agent/risks-and-mitigations | V | O |
| coverage | Dipongkor et al., "Test Coverage Analysis of Agentic Pull Requests", arXiv 2607.18057, 2026-07 (abstract). https://arxiv.org/abs/2607.18057 | A | O |
| cursor-bp | Lee Robinson, "Best practices for coding with agents", Cursor, 2026-01-09. https://cursor.com/blog/agent-best-practices | V | S O F |
| cursor-scaling | Wilson Lin, "Scaling long-running autonomous coding", Cursor, 2026-01-14. https://cursor.com/blog/scaling-agents | V/E | O F |
| cynthia | Cynthia, Muttakin, Roy, "Beyond Bug Fixes: Post-Merge Code Quality Issues in Agent-Generated Pull Requests", arXiv 2601.20109, 2026-01 (abstract). https://arxiv.org/abs/2601.20109 | A | F |
| dora | 2025 DORA report, Google Cloud, 2025-09-23 (summary pages). https://cloud.google.com/blog/products/ai-machine-learning/announcing-the-2025-dora-report | I | S O F |
| ehsani | Ehsani et al., "Where Do AI Coding Agents Fail? An Empirical Study of Failed Agentic Pull Requests in GitHub", MSR 2026, arXiv 2601.15195. https://arxiv.org/html/2601.15195 | A | S O |
| eth-agentsmd | Gloaguen et al., "Evaluating AGENTS.md: Are Repository-Level Context Files Helpful for Coding Agents?", arXiv 2602.11988, 2026-02 (abstract; re-checked at consolidation). https://arxiv.org/abs/2602.11988 | A | S O F |
| factory | "Agent Readiness", Factory, 2026-01-20. https://factory.com/news/agent-readiness | V | O F |
| faros | "The AI Productivity Paradox", Faros AI, 2025-07-23. https://www.faros.ai/blog/ai-software-engineering | I (vendor) | O F |
| fortune-replit | "AI coding tool Replit wiped database", Fortune, 2025-07-23. https://fortune.com/2025/07/23/ai-coding-tool-replit-wiped-database-called-it-a-catastrophic-failure/ | N | O |
| gitclear | "AI Copilot Code Quality: 2025 research", GitClear. https://www.gitclear.com/ai_assistant_code_quality_2025_research | I (vendor) | O F |
| github-agentsmd | Matt Nigh, "How to write a great agents.md: lessons from over 2,500 repositories", GitHub, 2025-11-19. https://blog.github.com/ai-and-ml/github-copilot/how-to-write-a-great-agents-md-lessons-from-over-2500-repositories/ | V | S O F |
| github-sec | Zhade, "How GitHub's agentic security principles make our AI agents as secure as possible", GitHub, 2025-11-25. https://blog.github.com/ai-and-ml/github-copilot/how-githubs-agentic-security-principles-make-our-ai-agents-as-secure-as-possible/ | V | F |
| google-migrations | Nikolov et al., "How is Google using AI for internal code migrations?", arXiv 2501.06972, 2025-01 (abstract). https://arxiv.org/abs/2501.06972 | E | O |
| hashimoto-ghostty | Mitchell Hashimoto, "Vibing a Non-Trivial Ghostty Feature", 2025-10-11. https://mitchellh.com/writing/non-trivial-vibing | P | O |
| hashimoto-journey | Mitchell Hashimoto, "My AI Adoption Journey", 2026-02-05. https://mitchellh.com/writing/my-ai-adoption-journey | P | S F |
| he-cursor | He et al., "Speed at the Cost of Quality: How Cursor AI Increases Short-Term Velocity and Long-Term Complexity in Open-Source Projects", MSR 2026, arXiv 2511.04427 (abstract). https://arxiv.org/abs/2511.04427 | A | S F |
| huang-reuse | Huang et al., "More Code, Less Reuse", MSR 2026, arXiv 2601.21276 (abstract). https://arxiv.org/abs/2601.21276 | A | F |
| humanlayer | Kyle, "Writing a good CLAUDE.md", HumanLayer, 2025-11-25. https://www.humanlayer.dev/blog/writing-a-good-claude-md | P | O F |
| huntley | Geoffrey Huntley, "Ralph Wiggum as a 'software engineer'", 2025-07-14. https://ghuntley.com/ralph/ | P | F |
| impossiblebench | Zhong, Raghunathan, Carlini, "ImpossibleBench", arXiv 2510.20270, 2025-10. https://arxiv.org/html/2510.20270 | A | O F |
| kraishan | Kraishan, "Not All Agents Are Equal", arXiv 2609.17598, 2026-09 (abstract; single-author preprint). https://arxiv.org/abs/2609.17598 | A | F |
| latent-amp | "Amp: The Emperor Has No Clothes", Latent Space, 2025-09-25 (show page only). https://www.latent.space/p/amp-the-emperor-has-no-clothes | P | O |
| lee-types | Lee, Hassan, Hindle, "Mining Type Constructs Using Patterns in AI-Generated Code", MSR 2026, arXiv 2602.17955. https://arxiv.org/html/2602.17955 | A | O |
| llmstxt | Jeremy Howard, "The /llms.txt file", 2024-09-03. https://llmstxt.org/ | S | S O F |
| lulla | Lulla et al., "On the Impact of AGENTS.md Files on the Efficiency of AI Coding Agents", arXiv 2601.20404, 2026-01 (abstract). https://arxiv.org/abs/2601.20404 | A | O F |
| majors | "Observability for AI with Charity Majors", O'Reilly Radar podcast page, 2026-10-15 (page summary). https://www.oreilly.com/radar/podcast/generative-ai-in-the-real-world-observability-for-ai-with-charity-majors/ | P | O |
| mcmillan | McMillan, "Instruction Adherence in Coding Agent Configuration Files: A Factorial Study", arXiv 2605.10039, 2026-05 (abstract). https://arxiv.org/abs/2605.10039 | A | O |
| mcp-sec | MCP specification, "Security Best Practices" (draft). https://modelcontextprotocol.io/specification/draft/basic/security_best_practices | S | O |
| mcp-spec | Model Context Protocol Specification 2025-11-25. https://modelcontextprotocol.io/specification/2025-11-25 | S | S |
| metr-merge | Whitfill et al., "Many SWE-bench-passing PRs would not be merged into main", METR, 2026-03-10. https://metr.org/notes/2026-03-10-many-swe-bench-passing-prs-would-not-be-merged-into-main/ | A | F |
| metr-rct | Becker et al., "Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity", METR, 2025-07-10. https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/ | A | S O F |
| metr-update | METR uplift study update, 2026-02-24. https://metr.org/blog/2026-02-24-uplift-update/ | A | S O F |
| morris | Kief Morris, "Humans and Agents in Software Engineering Loops", martinfowler.com, 2026-03-04. https://martinfowler.com/articles/exploring-gen-ai/humans-and-agents.html | P | F |
| neon | "Git worktrees with Neon branching", Neon, 2026-09. https://neon.com/guides/git-worktrees-neon-branching | V | O |
| nvidia | Harang, "Practical Security Guidance for Sandboxing Agentic Workflows", NVIDIA AI Red Team, 2026-01-30. https://developer.nvidia.com/blog/practical-security-guidance-for-sandboxing-agentic-workflows-and-managing-execution-risk/ | V | F |
| octoverse | "Octoverse 2025", GitHub, 2025-10-28. https://blog.github.com/news-insights/octoverse/octoverse-a-new-developer-joins-github-every-second-as-ai-leads-typescript-to-1/ | I | O F |
| openai-harness | Ryan Lopopolo, "Harness engineering: leveraging Codex in an agent-first world", OpenAI, 2026-02-11. https://openai.com/index/harness-engineering/ | V/E | S O F |
| openai-plans | "Using PLANS.md for multi-hour problem solving", OpenAI Cookbook (archived). https://developers.openai.com/cookbook/articles/codex_exec_plans | V | F |
| openai-swebench | "Why we no longer evaluate SWE-bench Verified", OpenAI, 2026-02-23. https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/ | V | S |
| openai-uses-codex | "How OpenAI uses Codex", OpenAI, 2026-01-14. https://openai.com/business/guides-and-resources/how-openai-uses-codex/ | V | F |
| oracle | Banik, Chowdhury, Shamim, "All Smoke, No Alarm: Oracle Signals in Agent-Authored Test Code", arXiv 2606.18168, 2026-06 (abstract). https://arxiv.org/abs/2606.18168 | A | O |
| osmani | Addy Osmani, "Comprehension Debt", 2026-03-14. https://addyosmani.com/blog/comprehension-debt/ | P | F |
| pkg-halluc | Spracklen et al., "We Have a Package for You!", USENIX Security 2025, arXiv 2406.10279 (abstract). https://arxiv.org/abs/2406.10279 | A | O F |
| pnpm-sc | pnpm documentation, "Supply chain security". https://pnpm.io/supply-chain-security | S/V | F |
| register-replit | Sharwood, "Replit makes vibe-y promise to stop its AI agents making vibe coding disasters", The Register, 2025-07-22. https://www.theregister.com/2025/07/22/replit_saastr_response/ | N | F |
| ronacher-90 | Armin Ronacher, "90%", 2025-09-29. https://lucumr.pocoo.org/2025/9/29/90-percent/ | P | F |
| ronacher-lang | Armin Ronacher, "A Language for Agents", 2026-02-09. https://lucumr.pocoo.org/2026/2/9/a-language-for-agents/ | P | O |
| ronacher-recs | Armin Ronacher, "Agentic Coding Recommendations", 2025-06-12. https://lucumr.pocoo.org/2025/6/12/agentic-coding/ | P | O F |
| shanto | Shanto et al., "Toward an Evidence-Based Template for Agent Instruction Files", arXiv 2611.02383, 2026-11 (abstract). https://arxiv.org/abs/2611.02383 | A | O |
| skillsbench | Li et al., "SkillsBench", arXiv 2602.12670, 2026-02 (abstract). https://arxiv.org/abs/2602.12670 | A | F |
| snyk-nx | Liran Tal, "Weaponizing AI Coding Agents for Malware in the Nx Malicious Package", Snyk, 2025-08-27. https://snyk.io/blog/weaponizing-ai-coding-agents-for-malware-in-the-nx-malicious-package/ | I (vendor) | F |
| speckit-blog | Delimarsky, "Spec-driven development with AI", GitHub, 2025-09-02. https://blog.github.com/ai-and-ml/generative-ai/spec-driven-development-with-ai-get-started-with-a-new-open-source-toolkit/ | V | F |
| spotify-2 | Charas and Bruggmann, "Background Coding Agents: Context Engineering (Honk, Part 2)", Spotify, 2025-11-24. https://engineering.atspotify.com/2025/11/context-engineering-background-coding-agents-part-2 | E | O |
| spotify-3 | Charas and Bruggmann, "Background Coding Agents: Predictable Results Through Strong Feedback Loops (Honk, Part 3)", Spotify, 2025-12-09. https://engineering.atspotify.com/2025/12/feedback-loops-background-coding-agents-part-3 | E | O F |
| spotify-quality | Tyson Singer, "AI Changed How Spotify Builds", Spotify, 2026-09-16. https://engineering.atspotify.com/2026/9/ai-changed-how-spotify-builds-what-we-learned-and-fixed-about-quality-at-higher-velocity | E | O |
| steinberger | Peter Steinberger, "Just Talk To It", 2025-10. https://steipete.me/posts/just-talk-to-it | P | F |
| stripe-1 | Alistair Gray, "Minions: Stripe's one-shot, end-to-end coding agents", Stripe, 2026-02-09. https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents | E | O F |
| stripe-2 | Alistair Gray, "Minions, Part 2", Stripe, 2026-02-19. https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2 | E | O |
| supabase-mcp | Supabase MCP documentation, security guidance. https://supabase.com/docs/guides/getting-started/mcp | V | F |
| swebench-illusion | "The SWE-Bench Illusion: When State-of-the-Art LLMs Remember Instead of Reason", arXiv 2506.12286, 2025. https://arxiv.org/html/2506.12286v1 | A | S |
| task-level | "A Task-Level Evaluation of AI Agents in Open-Source Projects", arXiv 2602.02345, 2026. https://arxiv.org/html/2602.02345 | A | S |
| tw-bloat | Thoughtworks Radar, "Agent instruction bloat" (Caution, Nov 2026). https://www.thoughtworks.com/radar/techniques/agent-instruction-bloat | I | F |
| tw-mutation | Thoughtworks Radar, "Mutation testing" (Adopt, Nov 2026; re-checked at consolidation). https://www.thoughtworks.com/radar/techniques/mutation-testing | I | F |
| tw-radar | Thoughtworks Technology Radar, Techniques, Vol. 35, Nov 2026. https://www.thoughtworks.com/radar/techniques | I | F |
| tw-reference | Thoughtworks Radar, "Anchoring coding agents to a reference application" (Trial). https://www.thoughtworks.com/radar/techniques/anchoring-coding-agents-to-a-reference-application | I | F |
| tw-stacked | Thoughtworks Radar, "Stacked pull requests" (Caution). https://www.thoughtworks.com/radar/techniques/stacked-pull-requests | I | F |
| tw-theater | Thoughtworks Radar, "Human-in-the-loop theater" (Caution). https://www.thoughtworks.com/radar/techniques/human-in-the-loop-theater | I | F |
| tw-throughput | Thoughtworks Radar, "Coding throughput as a measure of productivity" (Caution). https://www.thoughtworks.com/radar/techniques/coding-throughput-as-a-measure-of-productivity | I | F |
| tw-tiered | Thoughtworks Radar, "Risk-tiered human oversight" (Trial; page text truncated). https://www.thoughtworks.com/radar/techniques/risk-tiered-human-oversight | I | F |
| type-constrained | Mündler et al., "Type-Constrained Code Generation with Language Models", arXiv 2504.09246, 2025-04 (abstract). https://arxiv.org/abs/2504.09246 | A | O F |
| veracode | Veracode GenAI Code Security Report, 2025-07-30. https://www.veracode.com/blog/genai-code-security-report/ | I (vendor) | S O F |
| vercel-evals | Jude Gao, "AGENTS.md outperforms skills in our agent evals", Vercel, 2026-01-27. https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals | V/E | O F |
| willison-anti | Simon Willison, "Anti-patterns: things to avoid", Agentic Engineering Patterns, 2026. https://simonwillison.net/guides/agentic-engineering-patterns/anti-patterns/ | P | F |
| willison-loops | Simon Willison, "Designing agentic loops", 2025-09-30. https://simonwillison.net/2025/Sep/30/designing-agentic-loops/ | P | O F |
| willison-manual | Simon Willison, "Agentic manual testing", Agentic Engineering Patterns, 2026. https://simonwillison.net/guides/agentic-engineering-patterns/agentic-manual-testing/ | P | F |
| willison-parallel | Simon Willison, "Embracing the parallel coding agent lifestyle", 2025-10-05. https://simonwillison.net/2025/Oct/5/parallel-coding-agents/ | P | F |
| willison-strongdm | Simon Willison on StrongDM's "software factory", 2026-02-07 (secondary account). https://simonwillison.net/2026/Feb/7/software-factory/ | P | F |
| willison-supabase | Simon Willison, "Supabase MCP can leak your entire SQL database", 2025-07-06. https://simonwillison.net/2025/Jul/6/supabase-mcp-lethal-trifecta/ | P | O |
| willison-tdd | Simon Willison, "Red/green TDD", Agentic Engineering Patterns, 2026. https://simonwillison.net/guides/agentic-engineering-patterns/red-green-tdd/ | P | F |
| willison-trifecta | Simon Willison, "The lethal trifecta for AI agents", 2025-06-16. https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/ | P | S O F |
| willison-vibe | Simon Willison, "Vibe engineering", 2025-10-07. https://simonwillison.net/2025/Oct/7/vibe-engineering/ | P | S F |
