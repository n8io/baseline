---
"app": minor
---

The Template Stop hook also runs when the branch has commits `origin/main` lacks, and the deny rules and sandbox now guard `.claude/`, the hook and guard scripts and `.github/`, block refspec pushes to `main`, the merge API and `gh run rerun`, and hide `.env*.local`, `~/.ssh`, `~/.config/gh` and `~/.npmrc` from the sandbox.
