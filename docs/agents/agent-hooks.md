# Agent hooks and deny rules

`.claude/settings.json` gives every Claude Code session in this repository the same fast feedback and the same hard limits. CI is still the gate; these catch the problem in the turn that caused it.

## Hooks

- `PostToolUse` on `Edit|Write|MultiEdit` runs `scripts/agent-hook-format.ts`: Biome `check --write` on the edited file only. It prints nothing when the file is clean and exits 2 with what Biome could not fix, so you see it in the same turn. Fix it and edit again.
- `Stop` runs `scripts/agent-hook-stop.ts`: when the working tree has changes or the branch has commits `origin/main` lacks, `turbo run check test:unit --affected` and the root unit tests (`vitest.unit.config.ts --changed origin/main`). It is quiet on a pass; on a failure it exits 2 with the failing lines, which blocks the stop. Fix the failure, do not skip it. A stop that already continued once because of the hook is let through, so an unfixable failure cannot loop: report it instead.
- `PreToolUse` on `Bash` runs `scripts/agent-hook-push.ts`: a `git push` goes ahead only when /security-review ran on exactly the code in HEAD; otherwise it exits 2 and the push never starts. `PreToolUse` on `Skill` and `UserPromptExpansion` on `security-review` run `scripts/agent-hook-review-record.ts` as the skill loads: it writes HEAD's tree to `.git/claude-security-review` and points a missing `origin/HEAD` at `origin/main`, which the skill diffs against (cloud clones lack it, which made the skill fail). So: commit, run /security-review, fix and commit, run it again if the code changed, then push. A reworded commit keeps the review; any code change, a merge of main included, needs a new one. Deny rules and the sandbox keep agents from writing the review file themselves. The push hook sets `onFailure: "block"`, so a crash blocks the push too.
- `PreToolUse` on `Bash` also runs `scripts/agent-hook-pr-create.ts`: `gh pr create` needs `--title` and `--body-file`, and runs `pnpm pre-pr` on that file (the `pr-tier`, `pr-evidence`, `tests-weakened` and `pr-fix-test` checks, and any left-over `TODO` from `pnpm pr-body-draft`); a failing body exits 2 and the pull request never opens. Start the body with `pnpm pr-body-draft --title <title> > body.md`.
- `.githooks/pre-push` (set up by `pnpm install`, which runs `prepare`) runs `scripts/agent-hook-git-push.ts`: the same rule for a `git push` from any session, including one started outside this repository, where the Claude Code hooks above never load. Such a session cannot record a review, so start sessions in the repository.

## Deny rules

The settings refuse: reading `.env`, `.env.local`, `.env.*.local`, `*.pem` and `*.key` (the committed `.env.schema`, `.env.development`, `.env.production` and `.env.test` stay readable, because a deny rule always beats an allow rule); editing `.claude/**`, `dist/`, `build/`, the generated SDK (`openapi.json`, `sdk.ts`), `pnpm-lock.yaml` and migration `snapshot.json` files; `git push --force`, `git push origin main` and `gh pr merge --admin`.

Regenerate a generated file with its script. Change the lockfile with `pnpm`. Change `.claude/settings.json` by hand as a person, never as an agent. `test/agent-settings.test.ts` fails when a rule is dropped or a hook script goes missing.

Deny rules also block Edit and Write of `.claude/`, `scripts/agent-hook-*`, `scripts/pr-size-*`, `scripts/tests-weakened-*` and `.github/`, a push to `main` by refspec, a `+` force refspec, the pull request merge API and `gh run rerun`; the sandbox denies writes to the same paths and reads of `.env*.local`, `~/.ssh`, `~/.config/gh` and `~/.npmrc`. A change to a guarded path is made by a person.
