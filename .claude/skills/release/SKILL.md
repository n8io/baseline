---
name: release
description: Walk a person through shipping a change to a Package, the Template or app-ci.yml, from changeset to published release. Manual only.
disable-model-invocation: true
---

# Release walkthrough

The steps are in [docs/agents/release.md](../../../docs/agents/release.md); read it first. This skill holds how to guide.

- Take one step at a time. Say what the step does and why, show the command, and run it only after the person says go.
- After each step, show what changed and how to tell it worked. Stop at the first failure and explain it before you try anything else.
- Ask before anything that cannot be undone: merging the Version packages PR publishes to npmjs, and a published version cannot be reused.
- End by summarising what was released and where Projects pick it up.
